import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:number_flow_flutter/number_flow_flutter.dart';
import 'package:open_filex/open_filex.dart';
import 'package:share_plus/share_plus.dart';

import '../models/cdd.dart';
import '../l10n/l10n.dart';
import '../models/inspection.dart';
import '../models/maintenance.dart' show describeProposal;
import '../services/api.dart';
import '../services/app_review_prompt.dart';
import '../services/document_file.dart';
import '../services/kivilo_auth.dart';
import '../services/lidar_scanner.dart';
import '../services/product_events.dart';
import '../services/capture_queue.dart';
import '../services/finding_photos.dart';
import '../services/report_pdf_file.dart';
import '../services/whatsapp_share.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_icons.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_routes.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_theme.dart';
import '../ui/kivilo_view_tabs.dart';
import '../ui/marked_network_photo.dart';
import '../ui/page_context_title.dart';
import '../ui/tenant_handover.dart';
import '../widgets/floor_plan_map.dart';
import 'addenda_screen.dart';
import 'finding_editor_screen.dart';
import 'room_screen.dart';
import 'signature_screen.dart';
import 'maintenance_case_screen.dart';
import 'report_screen.dart';
import 'supporting_documents_screen.dart';

class InspectionScreen extends StatefulWidget {
  const InspectionScreen({
    super.key,
    required this.id,
    this.api,
    this.reportPdf,
    this.lidarScanner,
  });
  final String id;
  final Api? api;
  final ReportPdfFile? reportPdf;
  final LidarScanner? lidarScanner;

  @override
  State<InspectionScreen> createState() => _InspectionScreenState();
}

class _InspectionScreenState extends State<InspectionScreen> {
  late final _api = widget.api ?? Api();
  late Loading<InspectionDetail> _loading = _api.load(
    () => _api.inspection(widget.id),
    retainKey: 'inspection:${widget.id}',
  );
  bool _busy = false;
  bool _sharingWhatsApp = false;
  String? _sharedUrl;
  String? _error;
  int _roomViewTab = 0;

  Future<void> _refresh() async {
    final next = _api.load(
      () => _api.inspection(widget.id),
      savedFirst: false,
      retainKey: 'inspection:${widget.id}',
    );
    setState(() {
      _loading = next;
    });
    await next.fresh;
    if (mounted && identical(_loading, next)) {
      setState(() => _sharedUrl = null);
    }
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
      if (mounted) await _refresh();
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _addRoom() async {
    final controller = TextEditingController();
    final name = await showKiviloDrawer<String>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: Text(t.roomAddTitle),
        content: TextField(
          controller: controller,
          autofocus: true,
          maxLength: 80,
          textCapitalization: TextCapitalization.words,
          decoration: InputDecoration(labelText: t.roomName),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text(t.cancel),
          ),
          FilledButton(
            onPressed: () =>
                Navigator.pop(context, capitalizeRoomName(controller.text)),
            child: Text(t.add),
          ),
        ],
      ),
    );
    controller.dispose();
    if (name != null && name.isNotEmpty) {
      await _run(() async {
        await _api.addRoom(widget.id, name);
      });
    }
  }

  Future<void> _openRoom(RoomSummary room, InspectionDetail inspection) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => RoomScreen(
          inspectionId: widget.id,
          roomId: room.id,
          editable: inspection.isOpen,
          property: inspection.property,
          inspectionKind: inspection.kind,
          walkthroughRooms: inspection.rooms,
          floorPlans: inspection.floorPlans,
          propertyId: inspection.propertyId,
          api: _api,
        ),
      ),
    );
    if (mounted) await _refresh();
  }

  Future<void> _sendForSignature(
    InspectionDetail inspection, {
    bool finish = false,
  }) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final ownerId = KiviloAuth.instance.currentUser?.id;
      if (ownerId == null) throw StateError('Sign in again before sending.');
      final queue = CaptureQueue();
      late final ({int captures, int edits}) pending;
      try {
        pending = await queue.pendingForInspection(widget.id, ownerId);
      } finally {
        await queue.close();
      }
      if (!mounted) return;
      if (pending.captures > 0 || pending.edits > 0) {
        await showKiviloDrawer<void>(
          context: context,
          builder: (context) => KiviloDrawer(
            title: Text(t.stillUploading),
            content: Text(t.somePhotosOrChangesHaveNotUploaded),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context),
                child: Text(t.ok),
              ),
            ],
          ),
        );
        return;
      }
      // CEA requires due diligence on both parties before the tenancy is signed. A soft
      // check: the agent can still send, but has to choose to (operators' preview).
      // CEA is Singapore's; a Malaysian property has no such check.
      final tenancyId = inspection.tenancyRecordId;
      if (inspection.clientChecksEnabled &&
          inspection.kind == 'CHECK_IN' &&
          tenancyId != null &&
          inspection.country == 'SG') {
        final checks = await _api.tenancyVerification(tenancyId);
        if (!mounted) return;
        if (checks != null && !checks.bothVerified) {
          final choice = await showKiviloDrawer<String>(
            context: context,
            builder: (context) => _UnverifiedPartiesDrawer(
              checks: checks,
              inspection: inspection,
            ),
          );
          if (!mounted || choice == null) return;
          if (choice == 'remind') {
            await _api.verifyTenancy(tenancyId);
            for (final check in [checks.landlord, checks.tenant]) {
              if (check != null && check.status == 'WAITING_FOR_CLIENT') {
                await _api.requestParticulars(check.caseId);
              }
            }
            if (mounted) {
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(content: Text(t.remindersSentToThePartiesWithAn)),
              );
            }
            return;
          }
        }
      }
      if (!mounted) return;
      final agreed = await showKiviloDrawer<bool>(
        context: context,
        builder: (context) => KiviloDrawer(
          title: Text(finish ? t.finishCheckOut : t.sendForSignatureTitle),
          content: Text(
            finish
                ? t.finishCheckOutBody
                : t.sendForSignatureBody(inspection.rooms.length),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: Text(t.cancel),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: Text(finish ? t.finishCheckOut : t.send),
            ),
          ],
        ),
      );
      if (agreed == true) {
        HapticFeedback.mediumImpact();
        if (finish || (inspection.signingRound ?? 0) > 0) {
          await _api.changeCheckOutSigning(
            widget.id,
            finish ? (inspection.isOpen ? 'finish' : 'close') : 'send',
            inspection.signingRound!,
          );
        } else {
          await _api.completeReview(widget.id);
        }
        if (mounted) await _refresh();
      }
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _recall(InspectionDetail inspection) async {
    final reopening = inspection.canReopenUnsignedCheckOut;
    final label = reopening ? 'Reopen to edit' : t.recallAndEdit;
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: Text(label),
        content: Text(
          reopening
              ? 'This check-out has no signatures, updates, or deposit statement yet. Reopening moves it back to Review so you can edit rooms, items, or photos.'
              : t.recallCheckOutBody,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(t.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(label),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted) {
      HapticFeedback.mediumImpact();
      await _run(() async {
        if (inspection.kind == 'CHECK_OUT' &&
            inspection.status == 'AWAITING_SIGNATURE') {
          await _api.changeCheckOutSigning(
            widget.id,
            'recall',
            inspection.signingRound ?? 0,
          );
        } else {
          await _api.recallOrReopenInspection(
            widget.id,
            round: inspection.signingRound ?? 0,
          );
        }
        _sharedUrl = null;
      });
    }
  }

  Future<void> _sign(
    String stakeholderId,
    String name,
    String role,
    int round,
  ) async {
    final signed = await Navigator.of(context).push<bool>(
      kiviloModalRoute(
        (_) => SignatureScreen(
          signingRound: round,
          inspectionId: widget.id,
          stakeholderId: stakeholderId,
          name: name,
          role: role,
          api: _api,
        ),
      ),
    );
    if (signed == true && mounted) {
      await _refresh();
      final inspection = await _loading.fresh;
      if (mounted && role == 'Tenant' && inspection.kind == 'CHECK_IN') {
        await showTenantHandover(context, inspectionId: widget.id, api: _api);
      }
      if (mounted && inspection.status == 'COMPLETED') {
        unawaited(
          AppReviewPrompt.maybeRequest(trigger: ReviewTrigger.signedReport),
        );
      }
    }
  }

  /// For a party who is not at the handover: the server emails them a link to sign on
  /// their own phone, after signing in as themselves.
  Future<void> _emailSigningLink(String stakeholderId, String name) =>
      _run(() async {
        await _api.emailSigningLink(widget.id, stakeholderId);
        if (mounted) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(SnackBar(content: Text(t.signingLinkSent(name))));
        }
      });

  Future<void> _pdf(
    InspectionDetail inspection, {
    Rect? shareOrigin,
  }) => _run(() async {
    final url = await _api.reportPdf(widget.id);
    final file = await (widget.reportPdf ?? ReportPdfFile()).download(
      url,
      'Kivilo ${inspection.kind == 'CHECK_OUT' ? 'check-out' : 'check-in'} ${inspection.property}',
    );
    if (!mounted) return;
    if (shareOrigin != null) {
      await SharePlus.instance.share(
        ShareParams(
          files: [XFile(file.path, mimeType: 'application/pdf')],
          subject: 'Kivilo report, ${inspection.property}',
          sharePositionOrigin: shareOrigin,
        ),
      );
    } else {
      final result = await OpenFilex.open(
        file.path,
        type: 'application/pdf',
        uti: 'com.adobe.pdf',
      );
      if (result.type != ResultType.done) {
        throw ApiFailure(
          result.type == ResultType.noAppToOpen
              ? t.pdfNoViewer
              : t.pdfOpenFailed,
          null,
        );
      }
    }
  });

  Future<void> _share(InspectionDetail inspection, Rect origin) =>
      _run(() async {
        final url =
            inspection.shareUrl ?? _sharedUrl ?? await _api.share(widget.id);
        _sharedUrl = url;
        if (!mounted) return;
        await SharePlus.instance.share(
          ShareParams(
            text: url,
            subject: 'Kivilo report, ${inspection.property}',
            sharePositionOrigin: origin,
          ),
        );
      });

  Future<void> _shareWhatsAppReport(InspectionDetail inspection) async {
    if (_busy || _sharingWhatsApp) return;
    var url = inspection.shareUrl ?? _sharedUrl;
    if (url == null) {
      final confirmed = await showKiviloDrawer<bool>(
        context: context,
        builder: (drawerContext) => KiviloDrawer(
          title: Text(t.shareOnWhatsApp),
          content: Text(t.shareLinkWarning),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(drawerContext, false),
              child: Text(t.cancel),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(drawerContext, true),
              child: Text(t.shareOnWhatsApp),
            ),
          ],
        ),
      );
      if (confirmed != true || !mounted) return;
    }
    setState(() => _sharingWhatsApp = true);
    var minted = false;
    try {
      if (url == null) {
        url = await _api.share(widget.id);
        minted = true;
        if (mounted) {
          setState(() => _sharedUrl = url);
        } else {
          _sharedUrl = url;
        }
      }
      await shareOnWhatsApp(
        whatsappCompletedReportMessage(
          address: inspection.property,
          reportKind:
              inspection.kind == 'CHECK_OUT' ? 'check-out' : 'check-in',
          reportLink: url,
        ),
      );
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _sharingWhatsApp = false);
    }
    if (minted && mounted) {
      unawaited(_refresh().catchError((_) {}));
    }
  }

  Future<void> _shareWhatsAppSigningLink(
    InspectionDetail inspection,
    SigningParty party,
    String name,
  ) async {
    final link = kiviloSigningLink(
      inspection.id,
      email: party.email,
      round: inspection.signingRound,
    );
    try {
      await shareOnWhatsApp(
        whatsappSigningLinkMessage(
          address: inspection.property,
          reportKind: inspection.kind == 'CHECK_OUT' ? 'check-out' : 'check-in',
          signingLink: link,
          recipientName: name,
        ),
      );
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    }
  }

  Future<void> _startCheckOut(InspectionDetail inspection) async {
    if (inspection.checkOutId != null) {
      await Navigator.of(context).push<void>(
        MaterialPageRoute(
          builder: (_) =>
              InspectionScreen(id: inspection.checkOutId!, api: _api),
        ),
      );
      if (mounted) await _refresh();
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final id = await _api.startCheckOut(widget.id);
      if (!mounted) return;
      await Navigator.of(context).push<void>(
        MaterialPageRoute(
          builder: (_) => InspectionScreen(id: id, api: _api),
        ),
      );
      if (mounted) await _refresh();
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _addFinding(InspectionDetail inspection) async {
    final owner = KiviloAuth.instance.currentUser?.id;
    final saved = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => FindingEditorScreen(
          inspectionId: widget.id,
          api: _api,
          currency: inspection.currency,
          maintenanceHistory: inspection.maintenanceHistory,
          checkOutItems: inspection.checkOutItems,
          checkInItems: inspection.checkInItems,
          onSave: (data) => _api.createFinding(widget.id, data, ownerId: owner),
          onRecover: (id, data) =>
              _api.updateFinding(widget.id, id, data, ownerId: owner),
        ),
      ),
    );
    if (saved == true && mounted) {
      try {
        await _refresh();
      } catch (error) {
        if (mounted) setState(() => _error = plainError(error));
      }
    }
  }

  Future<void> _editFinding(
    Finding finding,
    InspectionDetail inspection,
  ) async {
    final owner = KiviloAuth.instance.currentUser?.id;
    final saved = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => FindingEditorScreen(
          finding: finding,
          inspectionId: widget.id,
          api: _api,
          currency: inspection.currency,
          maintenanceHistory: inspection.maintenanceHistory,
          checkOutItems: inspection.checkOutItems,
          checkInItems: inspection.checkInItems,
          onSave: (data) =>
              _api.updateFinding(widget.id, finding.id, data, ownerId: owner),
          onRecover: (id, data) =>
              _api.updateFinding(widget.id, id, data, ownerId: owner),
          onRemove: () =>
              _api.deleteFinding(widget.id, finding.id, ownerId: owner),
        ),
      ),
    );
    if (saved == true && mounted) {
      try {
        await _refresh();
      } catch (error) {
        if (mounted) setState(() => _error = plainError(error));
      }
    }
  }

  /// With no findings, publishing states that no damage was found, so the drawer says
  /// exactly that and the request carries the confirmation the server requires.
  Future<void> _publishFindings(InspectionDetail inspection) async {
    final noFindings = inspection.findings.isEmpty;
    final owner = KiviloAuth.instance.currentUser?.id;
    if (owner != null) {
      try {
        if (await FindingPhotos.hasUnfinishedPhotos(widget.id, owner)) {
          if (mounted) {
            setState(() => _error = t.findingPhotosUnfinished);
          }
          return;
        }
      } catch (error) {
        if (mounted) setState(() => _error = plainError(error));
        return;
      }
    }
    if (!mounted) return;
    final depositForm = GlobalKey<FormState>();
    String? confirmedDeposit;
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: Text(noFindings ? t.confirmNoChanges : t.publishAssessmentTitle),
        content: Form(
          key: depositForm,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                noFindings
                    ? t.youAreConfirmingThatTheCheckOut
                    : t.publishAssessmentBody,
              ),
              if (inspection.needsDeposit) ...[
                const SizedBox(height: 16),
                TextFormField(
                  decoration: InputDecoration(
                    labelText: t.newDeposit(inspection.currency),
                    helperText: 'Enter 0 if no deposit was paid.',
                  ),
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  onChanged: (value) => confirmedDeposit = value.trim(),
                  validator: (value) =>
                      RegExp(
                        r'^\d{1,8}(?:\.\d{1,2})?$',
                      ).hasMatch(value?.trim() ?? '')
                      ? null
                      : 'Enter the amount paid, or 0.',
                ),
              ],
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(t.cancel),
          ),
          FilledButton(
            onPressed: () {
              if (depositForm.currentState!.validate()) {
                Navigator.pop(context, true);
              }
            },
            child: Text(noFindings ? t.confirmNoChangesLabel : t.publish),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      await _run(
        () => _api.publishFindings(
          widget.id,
          noFindings: noFindings,
          confirmedDeposit: confirmedDeposit,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) => ProductScreen(
    screen: ProductScreenName.inspection,
    child: Scaffold(
      appBar: AppBar(
        centerTitle: false,
        toolbarHeight: 72,
        title: StreamBuilder<InspectionDetail>(
          initialData: _loading.latest,
          stream: _loading.stream,
          builder: (context, snapshot) => PageContextTitle(
            title: snapshot.data == null
                ? t.inspection
                : snapshot.data!.kind == 'CHECK_IN'
                ? t.checkIn
                : t.checkOut,
            contextLabel: snapshot.data?.property ?? t.homeInspections,
          ),
        ),
      ),
      body: KiviloContent(
        maxWidth: 1120,
        child: RefreshIndicator(
          onRefresh: _refresh,
          child: StreamBuilder<InspectionDetail>(
            initialData: _loading.latest,
            stream: _loading.stream,
            builder: (context, snapshot) {
              final refusal =
                  snapshot.hasError &&
                  snapshot.error is ApiFailure &&
                  const {401, 403, 404}.contains(
                    (snapshot.error as ApiFailure).statusCode,
                  );
              if (snapshot.hasError && (!snapshot.hasData || refusal)) {
                return KiviloMessage(
                  icon: Icons.cloud_off_outlined,
                  title: t.couldNotOpenThisInspection,
                  body: plainError(snapshot.error!),
                  actionLabel: 'Try again',
                  onAction: _refresh,
                );
              }
              if (!snapshot.hasData) {
                return const KiviloListSkeleton(rows: 4);
              }
              final kivilo = context.kivilo;
              final inspection = snapshot.data!;
              final reviewed = inspection.rooms
                  .where((room) => room.reviewed)
                  .length;
              final reviewAgain = inspection.rooms
                  .where((room) => room.needsReviewAgain)
                  .toList();
              final isCheckIn = inspection.kind == 'CHECK_IN';
              final optionalSigning =
                  inspection.kind == 'CHECK_OUT' &&
                  inspection.signingRound != null;
              final signed = inspection.status == 'COMPLETED';
              final sent = !inspection.isOpen;
              final nextRoom = inspection.rooms
                  .where((room) => !room.reviewed)
                  .firstOrNull;
              final recording =
                  inspection.rooms.isEmpty ||
                  inspection.rooms.any(
                    (room) => const [
                      'PENDING',
                      'CAPTURING',
                      'PROCESSING',
                      'FAILED',
                    ].contains(room.status),
                  );
              final stage = sent
                  ? 2
                  : recording
                  ? 0
                  : 1;
              final steps = [
                t.stepRooms,
                t.stepReview,
                optionalSigning && (!sent || inspection.signingClosedByAgent)
                    ? t.stepFinish
                    : t.stepSign,
              ];
              return ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: kiviloScreenPadding,
                children: [
                  if (_api.offlineCopy) ...[
                    KiviloNotice(
                      tone: KiviloTone.warning,
                      child: Row(
                        children: [
                          Icon(
                            Icons.cloud_off_outlined,
                            color: kivilo.amber,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Text(
                              t.inspectionOffline,
                              style: Theme.of(context).textTheme.bodyMedium,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 18),
                  ],
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Container(
                        width: 48,
                        height: 48,
                        decoration: BoxDecoration(
                          color: kivilo.roseBlush,
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: Icon(
                          isCheckIn
                              ? Icons.login_outlined
                              : Icons.logout_outlined,
                          color: kivilo.accent,
                        ),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            KiviloEyebrow(
                              isCheckIn ? t.checkInReport : t.checkOutReport,
                            ),
                            const SizedBox(height: 4),
                            Text(
                              inspection.property,
                              style: Theme.of(context).textTheme.headlineMedium,
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      KiviloStatusPill(
                        status:
                            optionalSigning &&
                                inspection.isOpen &&
                                inspection.allRoomsReviewed
                            ? 'REVIEWED'
                            : inspection.status,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          t.roomCount(inspection.rooms.length),
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                      ),
                    ],
                  ),
                  if (inspection.isAsIs) ...[
                    const SizedBox(height: 14),
                    KiviloNotice(
                      tone: KiviloTone.warning,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            t.asIsBannerTitle,
                            style: Theme.of(context).textTheme.titleSmall
                                ?.copyWith(
                                  fontWeight: FontWeight.w600,
                                  color: kivilo.amber,
                                ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            t.asIsBannerBody,
                            style: Theme.of(context).textTheme.bodySmall
                                ?.copyWith(color: kivilo.amber),
                          ),
                        ],
                      ),
                    ),
                  ],
                  const SizedBox(height: 20),
                  Card(
                    color: kivilo.surface,
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Row(
                            children: [
                              for (var index = 0; index < 3; index++) ...[
                                if (index > 0)
                                  Padding(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 8,
                                    ),
                                    child: Icon(
                                      Icons.chevron_right,
                                      size: 16,
                                      color: kivilo.inkSubtle,
                                    ),
                                  ),
                                Expanded(
                                  child: Semantics(
                                    selected: !signed && stage == index,
                                    label: signed || index < stage
                                        ? t.stepComplete(
                                            index + 1,
                                            steps[index],
                                          )
                                        : stage == index
                                        ? t.stepCurrent(index + 1, steps[index])
                                        : t.step(index + 1, steps[index]),
                                    excludeSemantics: true,
                                    child: Column(
                                      children: [
                                        Container(
                                          width: 28,
                                          height: 28,
                                          alignment: Alignment.center,
                                          decoration: BoxDecoration(
                                            shape: BoxShape.circle,
                                            color: signed || index < stage
                                                ? kivilo.greenSoft
                                                : index == stage
                                                ? kivilo.roseBlush
                                                : kivilo.surfaceRaised,
                                          ),
                                          child: signed || index < stage
                                              ? Icon(
                                                  Icons.check_rounded,
                                                  size: 16,
                                                  color: kivilo.green,
                                                )
                                              : Text(
                                                  '${index + 1}',
                                                  style: TextStyle(
                                                    fontSize: 12,
                                                    fontWeight: FontWeight.w700,
                                                    color: index == stage
                                                        ? kivilo.accent
                                                        : kivilo.inkSecondary,
                                                  ),
                                                ),
                                        ),
                                        const SizedBox(height: 6),
                                        Text(
                                          steps[index],
                                          style: TextStyle(
                                            fontSize: 12,
                                            fontWeight: FontWeight.w600,
                                            color: !signed && index == stage
                                                ? kivilo.accent
                                                : kivilo.ink,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),
                          const SizedBox(height: 20),
                          Text(
                            signed
                                ? (inspection.signingClosedByAgent
                                      ? t.checkOutComplete
                                      : t.inspectionSigned)
                                : sent
                                ? t.waitingForSignatures
                                : inspection.allRoomsReviewed
                                ? (optionalSigning
                                      ? t.checkOutReady
                                      : t.readyToSendForSignature)
                                : recording
                                ? t.inspectionBuildRecord
                                : t.inspectionCheckEachRoom,
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          const SizedBox(height: 6),
                          Text(
                            signed
                                ? (inspection.signingClosedByAgent
                                      ? t.checkOutSavedBody
                                      : t.inspectionSignedBody)
                                : sent
                                ? t.inspectionSentBody
                                : inspection.allRoomsReviewed
                                ? (optionalSigning
                                      ? t.optionalCheckOutSignatures
                                      : t.inspectionRoomsReadyBody)
                                : recording
                                ? t.inspectionRecordingBody
                                : t.checkTheInventoryAgainstYourPhotosThen,
                            style: Theme.of(context).textTheme.bodyMedium,
                          ),
                          if (inspection.isOpen) ...[
                            if (reviewAgain.isNotEmpty) ...[
                              const SizedBox(height: 12),
                              KiviloNotice(
                                tone: KiviloTone.warning,
                                child: Text(
                                  t.roomsNeedReviewAgain(
                                    reviewAgain.length,
                                    reviewAgain
                                        .map((room) => room.name)
                                        .join(t.listSeparator),
                                  ),
                                  style: Theme.of(context).textTheme.bodyMedium,
                                ),
                              ),
                            ],
                            const SizedBox(height: 16),
                            KiviloProgressBar(
                              minHeight: 5,
                              value: inspection.rooms.isEmpty
                                  ? 0
                                  : reviewed / inspection.rooms.length,
                              color: kivilo.ctaBg,
                            ),
                            const SizedBox(height: 8),
                            NumberFlow(
                              value: reviewed,
                              suffix: t.roomsReviewedSuffix(
                                inspection.rooms.length,
                              ),
                              style: Theme.of(context).textTheme.bodySmall,
                              tabularNums: true,
                            ),
                            const SizedBox(height: kiviloHeadingGap),
                            if (nextRoom != null) ...[
                              Text(
                                'Next room: ${nextRoom.name}',
                                style: Theme.of(context).textTheme.bodyMedium,
                              ),
                              const SizedBox(height: 8),
                            ],
                            FilledButton.icon(
                              onPressed: _busy
                                  ? null
                                  : inspection.rooms.isEmpty
                                  ? _addRoom
                                  : inspection.allRoomsReviewed
                                  ? () => _sendForSignature(
                                      inspection,
                                      finish: optionalSigning,
                                    )
                                  : () => _openRoom(nextRoom!, inspection),
                              icon: Icon(
                                inspection.rooms.isEmpty
                                    ? Icons.add
                                    : inspection.allRoomsReviewed
                                    ? (optionalSigning
                                          ? Icons.check
                                          : Icons.draw_outlined)
                                    : Icons.chevron_right,
                              ),
                              iconAlignment: nextRoom == null
                                  ? IconAlignment.start
                                  : IconAlignment.end,
                              label: Text(
                                inspection.rooms.isEmpty
                                    ? t.homeAddFirstRoom
                                    : inspection.allRoomsReviewed
                                    ? (optionalSigning
                                          ? t.finishCheckOut
                                          : t.sendForSignature)
                                    : t.openRoom,
                              ),
                            ),
                            if (optionalSigning &&
                                inspection.allRoomsReviewed) ...[
                              const SizedBox(height: kiviloButtonGap),
                              OutlinedButton(
                                onPressed: _busy
                                    ? null
                                    : () => _sendForSignature(inspection),
                                child: Text(t.sendForSignature),
                              ),
                            ],
                          ],
                          if (optionalSigning && signed) ...[
                            const SizedBox(height: kiviloButtonGap),
                            OutlinedButton.icon(
                              onPressed: () => Navigator.of(context).push(
                                MaterialPageRoute<void>(
                                  builder: (_) => AddendaScreen(
                                    checkOut: true,
                                    inspectionId: widget.id,
                                    api: _api,
                                  ),
                                ),
                              ),
                              icon: const Icon(Icons.edit_outlined),
                              label: Text(t.writeUpdate),
                            ),
                            if (inspection.canReopenUnsignedCheckOut) ...[
                              const SizedBox(height: kiviloButtonGap),
                              OutlinedButton(
                                onPressed: _busy
                                    ? null
                                    : () => _recall(inspection),
                                child: const Text('Reopen to edit'),
                              ),
                            ],
                          ],
                          if ((inspection.canRecall ||
                                  (optionalSigning &&
                                      inspection.signatures.isEmpty)) &&
                              inspection.status == 'AWAITING_SIGNATURE') ...[
                            const SizedBox(height: kiviloButtonGap),
                            OutlinedButton(
                              onPressed: _busy
                                  ? null
                                  : () => _recall(inspection),
                              child: Text(t.recallAndEdit),
                            ),
                          ],
                          if (optionalSigning &&
                              inspection.status == 'AWAITING_SIGNATURE') ...[
                            const SizedBox(height: kiviloButtonGap),
                            TextButton(
                              onPressed: _busy
                                  ? null
                                  : () => _sendForSignature(
                                      inspection,
                                      finish: true,
                                    ),
                              child: Text(t.finishCheckOut),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Card(
                    color: kivilo.surface,
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            t.inspectionPeople,
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          const SizedBox(height: 12),
                          _personRow(
                            Icons.person_outline,
                            t.landlord,
                            inspection.landlord,
                          ),
                          const SizedBox(height: 10),
                          _personRow(
                            Icons.person_outline,
                            t.tenant,
                            inspection.tenant,
                          ),
                        ],
                      ),
                    ),
                  ),
                  if (isCheckIn &&
                      inspection.signatures.any(
                        (signature) =>
                            signature.stakeholderId == inspection.tenantId,
                      )) ...[
                    const SizedBox(height: 16),
                    OutlinedButton(
                      onPressed: () => showTenantHandover(
                        context,
                        inspectionId: widget.id,
                        api: _api,
                      ),
                      child: Text(t.tenantHandover),
                    ),
                  ],
                  if (inspection.baselineId != null) ...[
                    const SizedBox(height: kiviloButtonGap),
                    OutlinedButton.icon(
                      onPressed: () => Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => InspectionScreen(
                            id: inspection.baselineId!,
                            api: _api,
                          ),
                        ),
                      ),
                      icon: const Icon(Icons.compare_arrows_outlined),
                      label: Text(t.viewCheckInBaseline),
                    ),
                  ],
                  if (inspection.kind == 'CHECK_OUT' &&
                      inspection.baselineId == null &&
                      inspection.tenancyRecordId != null &&
                      inspection.priorConditionReport != null) ...[
                    const SizedBox(height: kiviloButtonGap),
                    _priorConditionReportCard(inspection),
                  ],
                  if (inspection.summary != null) ...[
                    const SizedBox(height: 16),
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              t.reportSummary,
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                            const SizedBox(height: 6),
                            Text(
                              inspection.summary!,
                              style: Theme.of(context).textTheme.bodyMedium,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                  if (_error != null) ...[
                    const SizedBox(height: 16),
                    KiviloNotice(
                      tone: KiviloTone.error,
                      child: Text(
                        _error!,
                        style: TextStyle(color: kivilo.red),
                      ),
                    ),
                  ],
                  const SizedBox(height: kiviloSectionGap),
                  KiviloSectionHeading(
                    title: t.stepRooms,
                    subtitle: inspection.rooms.isEmpty
                        ? t.roomsStartFirst
                        : t.roomsDetail,
                    action: inspection.isOpen && inspection.rooms.isNotEmpty
                        ? TextButton.icon(
                            onPressed: _busy ? null : _addRoom,
                            icon: const Icon(Icons.add),
                            label: Text(t.add),
                          )
                        : null,
                  ),
                  const SizedBox(height: kiviloHeadingGap),
                  if (inspection.floorPlans.isNotEmpty) ...[
                    KiviloViewTabs(
                      labels: [t.roomListTab, t.floorPlanTab],
                      selected: _roomViewTab,
                      onChanged: (index) =>
                          setState(() => _roomViewTab = index),
                    ),
                    const SizedBox(height: kiviloHeadingGap),
                  ],
                  if (inspection.floorPlans.isNotEmpty &&
                      _roomViewTab == 1 &&
                      inspection.propertyId != null)
                    FloorPlanMapWidget(
                      propertyId: inspection.propertyId!,
                      floorPlans: inspection.floorPlans,
                      canEdit: inspection.canEditFloorPlans,
                      api: _api,
                      lidarScanner: widget.lidarScanner,
                      onFloorPlansChanged: (_) => _refresh(),
                    )
                  else ...[
                    if (inspection.rooms.isEmpty)
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 20,
                            vertical: 30,
                          ),
                          child: Column(
                            children: [
                              Icon(
                                Icons.meeting_room_outlined,
                                size: 34,
                                color: kivilo.inkSubtle,
                              ),
                              const SizedBox(height: 12),
                              Text(
                                t.roomsEmpty,
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                              const SizedBox(height: 4),
                              Text(
                                t.roomsEmptyDetail,
                                textAlign: TextAlign.center,
                                style: Theme.of(context).textTheme.bodyMedium,
                              ),
                            ],
                          ),
                        ),
                      ),
                    LayoutBuilder(
                      builder: (context, constraints) {
                        final columns = constraints.maxWidth >= 760 ? 2 : 1;
                        final width =
                            (constraints.maxWidth - (columns - 1) * 12) /
                            columns;
                        return Wrap(
                          spacing: 12,
                          runSpacing: 10,
                          children: [
                            for (final room in inspection.rooms)
                              SizedBox(
                                width: width,
                                child: _roomCard(room, inspection),
                              ),
                          ],
                        );
                      },
                    ),
                    if (inspection.floorPlans.isEmpty &&
                        inspection.isOpen &&
                        inspection.canEditFloorPlans &&
                        inspection.propertyId != null) ...[
                      const SizedBox(height: kiviloButtonGap),
                      FloorPlanMapWidget(
                        propertyId: inspection.propertyId!,
                        floorPlans: const [],
                        canEdit: true,
                        api: _api,
                        lidarScanner: widget.lidarScanner,
                        compactEmpty: true,
                        onFloorPlansChanged: (_) => _refresh(),
                      ),
                    ],
                  ],
                  if (inspection.rooms.isNotEmpty) const SizedBox(height: 10),
                  if (inspection.status == 'AWAITING_SIGNATURE' ||
                      inspection.status == 'COMPLETED') ...[
                    const SizedBox(height: kiviloSectionGap),
                    KiviloSectionHeading(
                      title: t.signatures,
                      subtitle: t.signaturesDetail,
                    ),
                    const SizedBox(height: kiviloHeadingGap),
                    Card(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          _signatureTile(
                            inspection,
                            inspection.landlordId,
                            inspection.landlord,
                            'Landlord',
                          ),
                          const Divider(height: 1, indent: 72),
                          _signatureTile(
                            inspection,
                            inspection.tenantId,
                            inspection.tenant,
                            'Tenant',
                          ),
                        ],
                      ),
                    ),
                  ],
                  if (inspection.status == 'COMPLETED') ...[
                    const SizedBox(height: kiviloSectionGap),
                    KiviloSectionHeading(
                      title: t.shareReport,
                      subtitle: t.shareReportDetail,
                    ),
                    const SizedBox(height: kiviloHeadingGap),
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Row(
                              children: [
                                Icon(
                                  Icons.link_outlined,
                                  color: kivilo.accent,
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Text(
                                    inspection.signingClosedByAgent
                                        ? t.checkOutComplete
                                        : t.shareReportSigned,
                                    style: Theme.of(
                                      context,
                                    ).textTheme.titleMedium,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: kiviloHeadingGap),
                            FilledButton.icon(
                              onPressed: _busy ? null : () => _pdf(inspection),
                              icon: const Icon(Icons.description_outlined),
                              label: Text(t.viewPdf),
                            ),
                            const SizedBox(height: kiviloButtonGap),
                            Builder(
                              builder: (context) => OutlinedButton.icon(
                                onPressed: _busy
                                    ? null
                                    : () {
                                        final box =
                                            context.findRenderObject()!
                                                as RenderBox;
                                        _pdf(
                                          inspection,
                                          shareOrigin:
                                              box.localToGlobal(Offset.zero) &
                                              box.size,
                                        );
                                      },
                                icon: const Icon(Icons.share_outlined),
                                label: Text(t.sharePdf),
                              ),
                            ),
                            const SizedBox(height: kiviloButtonGap),
                            Builder(
                              builder: (context) => OutlinedButton.icon(
                                onPressed: _busy
                                    ? null
                                    : () {
                                        final box =
                                            context.findRenderObject()!
                                                as RenderBox;
                                        _share(
                                          inspection,
                                          box.localToGlobal(Offset.zero) &
                                              box.size,
                                        );
                                      },
                                icon: const Icon(Icons.link_outlined),
                                label: Text(t.shareLink),
                              ),
                            ),
                            const SizedBox(height: kiviloButtonGap),
                            OutlinedButton.icon(
                              onPressed: (_busy || _sharingWhatsApp)
                                  ? null
                                  : () => _shareWhatsAppReport(inspection),
                              icon: const KiviloWhatsAppIcon(size: 18),
                              label: Text(t.shareOnWhatsApp),
                            ),
                            const SizedBox(height: 8),
                            Text(t.shareLinkWarning),
                            // The report as the parties read it, with every update since
                            // signing and who has acknowledged it.
                            if (inspection.kind == 'CHECK_IN' ||
                                optionalSigning) ...[
                              const SizedBox(height: kiviloButtonGap),
                              OutlinedButton.icon(
                                onPressed: () => Navigator.of(context).push(
                                  MaterialPageRoute<void>(
                                    builder: (_) => ReportScreen(
                                      id: widget.id,
                                      api: _api,
                                      canShare: true,
                                      initialShareUrl:
                                          inspection.shareUrl ?? _sharedUrl,
                                    ),
                                  ),
                                ),
                                icon: const Icon(Icons.fact_check_outlined),
                                label: Text(
                                  optionalSigning
                                      ? t.report
                                      : t.signedReportAndUpdates,
                                ),
                              ),
                              if (isCheckIn) ...[
                                const SizedBox(height: kiviloButtonGap),
                                OutlinedButton.icon(
                                  onPressed: () => Navigator.of(context).push(
                                    MaterialPageRoute<void>(
                                      builder: (_) => AddendaScreen(
                                        inspectionId: widget.id,
                                        api: _api,
                                      ),
                                    ),
                                  ),
                                  icon: const Icon(Icons.edit_outlined),
                                  label: Text(t.writeUpdate),
                                ),
                              ],
                            ],
                          ],
                        ),
                      ),
                    ),
                  ],
                  if (inspection.kind == 'CHECK_IN' &&
                      inspection.status == 'COMPLETED' &&
                      (inspection.access?.scope != 'INSPECTION' ||
                          inspection.checkOutId != null)) ...[
                    const SizedBox(height: kiviloSectionGap),
                    Card(
                      color: kivilo.surface,
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text(
                              t.endOfTenancy,
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                            const SizedBox(height: 5),
                            Text(
                              t.endOfTenancyDetail,
                              style: Theme.of(context).textTheme.bodyMedium,
                            ),
                            const SizedBox(height: kiviloHeadingGap),
                            OutlinedButton.icon(
                              onPressed: _busy
                                  ? null
                                  : () => _startCheckOut(inspection),
                              icon: const Icon(Icons.compare_arrows_outlined),
                              label: Text(
                                inspection.checkOutId == null
                                    ? t.startCheckOut
                                    : t.homeOpenCheckOut,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                  if (inspection.kind == 'CHECK_OUT' &&
                      (inspection.status == 'AWAITING_SIGNATURE' ||
                          inspection.status == 'COMPLETED'))
                    _findings(inspection),
                  if (inspection.maintenanceHistory.isNotEmpty) ...[
                    const SizedBox(height: kiviloSectionGap),
                    KiviloSectionHeading(
                      title: t.maintenanceHistory,
                      subtitle: t.maintenanceHistoryDetail,
                    ),
                    const SizedBox(height: kiviloHeadingGap),
                    if (inspection.kind == 'CHECK_OUT')
                      ?_unsettledCosts(inspection.maintenanceHistory),
                    for (final record in inspection.maintenanceHistory) ...[
                      Card(
                        child: ListTile(
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 4,
                          ),
                          leading: Icon(
                            Icons.home_repair_service_outlined,
                            color: _costOpen(record)
                                ? kivilo.amber
                                : kivilo.accent,
                          ),
                          title: Text(record['title'] as String),
                          subtitle: Text(
                            '${maintenanceStatusLabels[record['status']]}, '
                            '${t.repairCount(record['repairAttempts'] as int)}, '
                            '${t.mediaFileCount(record['evidence'] as int)}'
                            '${_costLine(record, inspection.currency)}',
                          ),
                          trailing: Icon(
                            Icons.chevron_right,
                            color: kivilo.inkSubtle,
                          ),
                          onTap: () => Navigator.of(context).push(
                            MaterialPageRoute<void>(
                              builder: (_) => MaintenanceCaseScreen(
                                caseId: record['id'] as String,
                                api: _api,
                              ),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(height: 10),
                    ],
                  ],
                  if (_busy) const Center(child: CircularProgressIndicator()),
                ],
              );
            },
          ),
        ),
      ),
    ),
  );

  Widget _priorConditionReportCard(InspectionDetail inspection) {
    final slot = inspection.priorConditionReport!;
    final latest = slot.files.firstOrNull;
    final tenancyId = inspection.tenancyRecordId!;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Icon(
                  Icons.description_outlined,
                  color: context.kivilo.accent,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    t.priorConditionReportTitle,
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              latest != null ? latest.fileName : t.priorConditionReportBody,
              style: Theme.of(context).textTheme.bodyMedium,
            ),
            const SizedBox(height: kiviloButtonGap),
            if (latest != null && slot.requestId != null)
              OutlinedButton.icon(
                onPressed: _busy
                    ? null
                    : () => _run(() async {
                        final url = await _api.supportingDocumentUrl(
                          tenancyId,
                          slot.requestId!,
                          latest.id,
                          ownerId: _api.currentOwnerId,
                        );
                        if (!mounted) return;
                        await DocumentFile().open(
                          context,
                          url: url,
                          fileName: latest.fileName,
                          mimeType: latest.mimeType,
                        );
                      }),
                icon: const Icon(Icons.open_in_new),
                label: Text(t.openPriorConditionReport),
              )
            else
              OutlinedButton.icon(
                onPressed: _busy
                    ? null
                    : () async {
                        await Navigator.of(context).push<void>(
                          MaterialPageRoute(
                            builder: (_) => SupportingDocumentsScreen(
                              tenancyId: tenancyId,
                              api: _api,
                            ),
                          ),
                        );
                        if (mounted) await _refresh();
                      },
                icon: const Icon(Icons.add),
                label: Text(t.attachPriorConditionReport),
              ),
          ],
        ),
      ),
    );
  }

  bool _costOpen(Map<String, dynamic> record) => const [
    'PENDING',
    'DISPUTED',
    'NOT_PROPOSED',
  ].contains(record['costStanding']);

  String _costLine(
    Map<String, dynamic> record,
    String currency,
  ) => switch (record['costStanding']) {
    'AGREED' =>
      '\n${t.costAgreed(switch (record['costAgreementTerms']) {
        // A server from before the terms were added sends only its English sentence.
        final Map<String, dynamic> terms => describeProposal(arrangedBy: terms['arrangedBy'] as String, payer: terms['payer'] as String, tenantCap: terms['tenantCap'] as String?, currency: currency),
        _ => '${record['costAgreement']}',
      })}',
    'PENDING' => '\n${t.costPending}',
    'DISPUTED' => '\n${t.costDisputed}',
    'NOT_PROPOSED' => '\n${t.costNotProposed}',
    _ => '',
  };

  /// At check-out the deposit is decided, so a repair whose cost nobody agreed is
  /// the argument about to happen. Shown, never resolved, here.
  Widget? _unsettledCosts(List<Map<String, dynamic>> history) {
    final open = history.where(_costOpen).length;
    if (open == 0) return null;
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: kivilo.amberSoft,
        borderRadius: BorderRadius.circular(16),
        border: dark ? null : Border.all(color: KiviloColors.amberBorder),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(Icons.handshake_outlined, color: kivilo.amber),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  t.costsOpen(open),
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 4),
                Text(
                  t.costsOpenBody,
                  style: Theme.of(context).textTheme.bodyMedium,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _personRow(IconData icon, String role, String name) => Row(
    children: [
      Icon(icon, size: 18, color: context.kivilo.inkSecondary),
      const SizedBox(width: 10),
      Expanded(
        child: Wrap(
          spacing: 12,
          runSpacing: 4,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            SizedBox(
              width: MediaQuery.textScalerOf(context).scale(74),
              child: Text(role, style: Theme.of(context).textTheme.bodySmall),
            ),
            Text(name, style: Theme.of(context).textTheme.bodyMedium),
          ],
        ),
      ),
    ],
  );

  Widget _roomCard(RoomSummary room, InspectionDetail inspection) => Card(
    child: InkWell(
      borderRadius: BorderRadius.circular(16),
      onTap: () => _openRoom(room, inspection),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    room.name,
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                ),
                Icon(Icons.chevron_right, color: context.kivilo.inkSubtle),
              ],
            ),
            const SizedBox(height: 7),
            KiviloStatusPill(
              status: inspection.isOpen && room.needsReviewAgain
                  ? 'REVIEW'
                  : room.status,
            ),
            const SizedBox(height: 8),
            Text(
              room.countsLabel,
              style: Theme.of(context).textTheme.bodySmall,
            ),
            if (inspection.isOpen && room.needsReviewAgain) ...[
              const SizedBox(height: 4),
              Text(
                t.roomReviewAgain,
                style: Theme.of(
                  context,
                ).textTheme.bodySmall?.copyWith(color: context.kivilo.amber),
              ),
            ],
            if (room.previews.isNotEmpty) ...[
              const SizedBox(height: 14),
              SizedBox(
                height: 76,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  itemCount: room.previews.length,
                  separatorBuilder: (_, _) => const SizedBox(width: 8),
                  itemBuilder: (context, index) => ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: SizedBox(
                      width: 92,
                      child: MarkedNetworkPhoto(
                        url: room.previews[index].url,
                        annotations: room.previews[index].annotations,
                        semanticLabel: t.roomPreview(room.name, index + 1),
                        cacheWidth:
                            (92 * MediaQuery.devicePixelRatioOf(context))
                                .round()
                                .clamp(140, 320),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    ),
  );

  Widget _signatureTile(
    InspectionDetail inspection,
    String id,
    String name,
    String role,
  ) {
    final kivilo = context.kivilo;
    final signed = inspection.signedBy(id);
    final awaiting = inspection.status == 'AWAITING_SIGNATURE';
    final party = inspection.signingParty(id);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ListTile(
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 16,
            vertical: 5,
          ),
          leading: Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: signed ? kivilo.greenSoft : kivilo.amberSoft,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(
              signed ? Icons.check_rounded : Icons.draw_outlined,
              color: signed ? kivilo.green : kivilo.amber,
            ),
          ),
          title: Text(name, style: Theme.of(context).textTheme.titleMedium),
          subtitle: Text(
            '${t.partyRole(role)}: ${signed
                ? t.signed
                : awaiting
                ? t.filterAwaitingSignature
                : t.noSignatureRecorded}',
          ),
          trailing: signed || !awaiting
              ? null
              : Icon(Icons.chevron_right, color: kivilo.inkSubtle),
          onTap: !signed && awaiting && !_busy
              ? () => _sign(id, name, role, inspection.signingRound ?? 0)
              : null,
        ),
        if (!signed && awaiting && party != null)
          _signingEmailRow(inspection, party, name),
      ],
    );
  }

  /// Under an unsigned party: whether they have been emailed the link to sign on their
  /// own phone, and buttons to email it or send via WhatsApp.
  Widget _signingEmailRow(
    InspectionDetail inspection,
    SigningParty party,
    String name,
  ) {
    final hasEmail = party.email != null && party.email!.trim().isNotEmpty;
    final status = !hasEmail
        ? t.noEmailOnFile
        : switch (party.emailState) {
            'SENT' => t.signingLinkEmailed(shortDate(party.emailedAt!)),
            'QUEUED' => t.signingLinkQueued,
            'FAILED' => t.signingLinkFailed,
            _ => t.signingLinkNotEmailed,
          };
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 12, 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(status, style: Theme.of(context).textTheme.bodySmall),
          if (hasEmail) ...[
            const SizedBox(height: 6),
            KiviloButtonRow(
              spacing: 8,
              stackBelowWidth: 280,
              children: [
                TextButton.icon(
                  onPressed: _busy || party.emailState == 'QUEUED'
                      ? null
                      : () => _emailSigningLink(party.stakeholderId, name),
                  icon: const Icon(Icons.mail_outline, size: 18),
                  label: Text(
                    party.emailState == null ? t.emailSigningLink : t.resend,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                TextButton.icon(
                  onPressed: _busy
                      ? null
                      : () =>
                            _shareWhatsAppSigningLink(inspection, party, name),
                  icon: const KiviloWhatsAppIcon(size: 18),
                  label: Text(
                    t.whatsappLabel,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _findings(InspectionDetail inspection) {
    final kivilo = context.kivilo;
    return Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const SizedBox(height: kiviloSectionGap),
      KiviloSectionHeading(
        title: t.changesAtCheckOut,
        subtitle: inspection.findings.isEmpty
            ? t.recordAnythingThatDiffersFromTheAgreed
            : t.changesRecordedCount(inspection.findings.length),
      ),
      if (inspection.latestAssessment != null) ...[
        const SizedBox(height: 12),
        Card(
          color: kivilo.greenSoft,
          child: ListTile(
            contentPadding: const EdgeInsets.symmetric(
              horizontal: 16,
              vertical: 4,
            ),
            title: Text(
              t.publishedVersion(inspection.latestAssessment!.version),
              style: Theme.of(context).textTheme.titleMedium,
            ),
            subtitle: Text(inspection.latestAssessment!.publishedAt),
            leading: Icon(
              Icons.verified_outlined,
              color: kivilo.green,
            ),
          ),
        ),
      ],
      const SizedBox(height: kiviloHeadingGap),
      if (inspection.findings.isEmpty)
        Card(
          color: kivilo.surface,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    const Icon(Icons.check_circle_outline, size: 22),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        t.nothingRecordedYet,
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  // Changes are added and published once the check-out is finished.
                  inspection.status == 'COMPLETED'
                      ? t.addDamageWearMissingItemsOrImprovements
                      : t.findingsAfterFinish,
                  style: Theme.of(context).textTheme.bodyMedium,
                ),
                if (inspection.status == 'COMPLETED') ...[
                  const SizedBox(height: 14),
                  OutlinedButton.icon(
                    onPressed: _busy ? null : () => _addFinding(inspection),
                    icon: const Icon(Icons.add),
                    label: Text(t.addChange),
                  ),
                ],
              ],
            ),
          ),
        ),
      for (final finding in inspection.findings) ...[
        Card(
          child: InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: _busy ? null : () => _editFinding(finding, inspection),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Text(
                          finding.itemLabel ??
                              finding.baselineLabel ??
                              finding.changeType,
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Icon(
                        Icons.chevron_right,
                        color: kivilo.inkSubtle,
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      _findingTag(
                        findingChangeLabels[finding.changeType] ??
                            finding.changeType,
                      ),
                      _findingTag(
                        findingVerdictLabels[finding.verdict] ??
                            finding.verdict,
                      ),
                      // Drafted by the old AI comparison, not yet confirmed.
                      if (!finding.editedByHuman)
                        _findingTag(
                          t.findingUnconfirmed,
                          tint: kivilo.roseBlush,
                          color: kivilo.accent,
                        ),
                    ],
                  ),
                  const SizedBox(height: 11),
                  Text(
                    finding.rationale,
                    style: Theme.of(context).textTheme.bodyMedium,
                  ),
                  if (finding.estimatedCost != null) ...[
                    const SizedBox(height: 8),
                    Text(
                      'Estimated cost: ${inspection.currency} ${finding.estimatedCost}',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
        const SizedBox(height: 10),
      ],
      if (inspection.findings.isNotEmpty &&
          inspection.status == 'COMPLETED') ...[
        const SizedBox(height: 2),
        OutlinedButton.icon(
          onPressed: _busy ? null : () => _addFinding(inspection),
          icon: const Icon(Icons.add),
          label: Text(t.addAnotherChange),
        ),
      ],
      if (inspection.findings.any((finding) => !finding.editedByHuman)) ...[
        const SizedBox(height: 4),
        Text(
          t.findingsConfirmFirst,
          style: Theme.of(context).textTheme.bodySmall,
        ),
      ],
      if (inspection.assessmentDraftChanged &&
          inspection.status == 'COMPLETED') ...[
        const SizedBox(height: 14),
        FilledButton.icon(
          onPressed:
              _busy ||
                  inspection.findings.any((finding) => !finding.editedByHuman)
              ? null
              : () => _publishFindings(inspection),
          icon: const Icon(Icons.publish_outlined),
          label: Text(
            inspection.findings.isEmpty
                ? t.confirmNoChangesLabel
                : inspection.latestAssessment == null
                ? t.publishAssessment
                : t.publishNewVersion,
          ),
        ),
      ],
    ],
  );
  }

  Widget _findingTag(
    String text, {
    Color? tint,
    Color? color,
  }) {
    final kivilo = context.kivilo;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
      decoration: BoxDecoration(
        color: tint ?? kivilo.surfaceRaised,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: color ?? kivilo.inkSecondary,
        ),
      ),
    );
  }
}

/// Before a check-in goes for signature: which parties are not verified yet, and the
/// choice to remind them or send anyway.
class _UnverifiedPartiesDrawer extends StatelessWidget {
  const _UnverifiedPartiesDrawer({
    required this.checks,
    required this.inspection,
  });

  final TenancyVerification checks;
  final InspectionDetail inspection;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    String state(PartyCheck? check) => switch (check) {
      null => 'Not started',
      PartyCheck(verified: true) => 'Verified',
      PartyCheck(status: 'ESCALATED') => 'Stopped: confirmed match',
      PartyCheck(needsCorrection: true) => 'Details need correcting',
      PartyCheck(status: 'NEEDS_REVIEW') => 'Needs your review',
      _ => 'Waiting for their details',
    };
    return KiviloDrawer(
      title: Text(t.partiesNotVerifiedYet),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(t.ceaRequiresDueDiligenceOnTheLandlord, style: text.bodyMedium),
          const SizedBox(height: 12),
          for (final (who, check) in [
            ('Landlord', checks.landlord),
            ('Tenant', checks.tenant),
          ])
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Row(
                children: [
                  Icon(
                    check?.verified ?? false
                        ? Icons.check_circle
                        : Icons.schedule_rounded,
                    size: 20,
                    color: check?.verified ?? false
                        ? kivilo.green
                        : kivilo.inkSecondary,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      '$who: ${state(check)}',
                      style: text.bodyMedium,
                    ),
                  ),
                ],
              ),
            ),
          const SizedBox(height: 8),
          TextButton(
            style: kiviloTertiaryStyle(context),
            onPressed: () => Navigator.of(context).pop('send'),
            child: Text(t.sendForSignatureAnyway),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(t.cancel),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop('remind'),
          child: Text(t.sendReminders),
        ),
      ],
    );
  }
}
