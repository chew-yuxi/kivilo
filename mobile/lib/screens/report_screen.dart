import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../models/inspection.dart' show itemConditionLabels;
import '../models/report.dart';
import '../services/api.dart';
import '../services/app_review_prompt.dart';
import '../services/document_file.dart';
import '../services/kivilo_auth.dart';
import '../services/product_events.dart';
import '../services/saved_signature.dart';
import '../services/whatsapp_share.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_icons.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_theme.dart';
import '../ui/marked_network_photo.dart';
import '../ui/photo_gallery_viewer.dart';
import '../ui/page_context_title.dart';
import '../ui/tenant_handover.dart';
import '../widgets/floor_plan_map.dart';
import 'signature_screen.dart';
import '../services/photo_cache.dart';

/// The signed report, read-only: what the landlord and tenant agreed, laid out for a
/// phone. It shows exactly what the shared link shows, because the server loads both
/// from one definition.
class ReportScreen extends StatefulWidget {
  const ReportScreen({
    super.key,
    required this.id,
    this.api,
    this.documentFile,
    this.canShare,
    this.initialShareUrl,
  });
  final String id;
  final Api? api;
  final DocumentFile? documentFile;

  /// Whether the caller knows this viewer is an agent who may share the report.
  /// Parties (`SignedReport.isParty`) are always refused even if omitted.
  final bool? canShare;
  final String? initialShareUrl;

  @override
  State<ReportScreen> createState() => _ReportScreenState();
}

class _ReportScreenState extends State<ReportScreen> {
  late final _api = widget.api ?? Api();
  late Loading<SignedReport> _loading = _api.load(
    () => _api.report(widget.id),
    retainKey: 'report:${widget.id}',
  );

  Future<void> _refresh() async {
    final next = _api.load(
      () => _api.report(widget.id),
      savedFirst: false,
      retainKey: 'report:${widget.id}',
    );
    setState(() {
      _loading = next;
    });
    await next.fresh;
    if (mounted && identical(_loading, next)) {
      setState(() => _shareUrl = null);
    }
  }

  String? _acknowledging;
  bool _downloadingPdf = false;
  bool _sharingWhatsApp = false;
  late String? _shareUrl = widget.initialShareUrl;

  bool _canShare(SignedReport report) {
    if (report.isParty) return false;
    if (widget.canShare != null) return widget.canShare!;
    return report.canShareReport;
  }

  Future<void> _shareWhatsApp(SignedReport report) async {
    if (_sharingWhatsApp || !_canShare(report)) return;
    final reportKind = report.isCheckOut ? 'check-out' : 'check-in';
    String? link;
    if (report.status == 'COMPLETED') {
      link = report.shareUrl;
      if (link == null &&
          report.shareToken != null &&
          report.shareToken!.isNotEmpty) {
        link = kiviloPublicWebUri(
          '/reports/${Uri.encodeComponent(report.shareToken!)}',
        ).toString();
      }
      link ??= _shareUrl;
      if (link == null) {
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
    }
    setState(() => _sharingWhatsApp = true);
    try {
      final String message;
      if (report.status == 'COMPLETED') {
        final resolvedLink = link ?? await _api.share(report.id);
        _shareUrl = resolvedLink;
        message = whatsappCompletedReportMessage(
          address: report.property,
          reportKind: reportKind,
          reportLink: resolvedLink,
        );
      } else {
        message = whatsappSigningLinkMessage(
          address: report.property,
          reportKind: reportKind,
          signingLink: kiviloSigningLink(
            report.id,
            round: report.signingRound,
          ),
        );
      }
      await shareOnWhatsApp(message);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _sharingWhatsApp = false);
    }
  }

  Future<void> _openPdf(SignedReport report) async {
    if (_downloadingPdf) return;
    setState(() => _downloadingPdf = true);
    try {
      final url = await _api.reportPdf(report.id);
      if (!mounted) return;
      await (widget.documentFile ?? DocumentFile()).open(
        context,
        url: url,
        fileName:
            'Kivilo ${report.isCheckOut ? 'check-out' : 'check-in'} ${report.property}.pdf',
        mimeType: 'application/pdf',
      );
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _downloadingPdf = false);
    }
  }

  /// "I acknowledge this update", as whoever is signed in. The server decides which
  /// party that is; a failure leaves the button for another try.
  Future<void> _acknowledge(ReportAddendum addendum) async {
    setState(() => _acknowledging = addendum.id);
    try {
      await _api.acknowledgeAddendum(addendum.id);
      if (mounted) await _refresh();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _acknowledging = null);
    }
  }

  Future<void> _dispute(ReportAddendum addendum) async {
    var reason = '';
    final result = await showKiviloDrawer<String>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDrawerState) => KiviloDrawer(
          title: Text(t.disputeMoveIn),
          content: TextField(
            autofocus: true,
            minLines: 3,
            maxLines: 6,
            maxLength: 2000,
            decoration: InputDecoration(
              labelText: t.disputeMoveInLabel,
              helperText: t.disputeMoveInHelper,
            ),
            onChanged: (value) => setDrawerState(() => reason = value),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: Text(t.cancel),
            ),
            FilledButton(
              onPressed: reason.trim().isEmpty
                  ? null
                  : () => Navigator.pop(context, reason.trim()),
              child: Text(t.recordDispute),
            ),
          ],
        ),
      ),
    );
    if (result == null) return;
    setState(() => _acknowledging = addendum.id);
    try {
      await _api.disputeAddendum(addendum.id, result);
      if (mounted) await _refresh();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _acknowledging = null);
    }
  }

  /// The landlord or tenant is with the agent, or has no email: they read the update on
  /// this phone and tap to acknowledge it here, as they would sign here. The server
  /// checks the party belongs to the tenancy and records it as given in person.
  Future<void> _acknowledgeInPerson(
    ReportAddendum addendum,
    AddendumAcknowledgement party,
  ) async {
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: Text(t.handPhoneTo(party.name)),
        content: Text(
          t.acknowledgeInPersonBody(
            party.name,
            t.partyRole(party.role).toLowerCase(),
            addendum.number,
            addendum.title,
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(t.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(t.acknowledgeUpdate),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _acknowledging = addendum.id);
    try {
      await _api.acknowledgeAddendumInPerson(addendum.id, party.stakeholderId!);
      if (mounted) await _refresh();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _acknowledging = null);
    }
  }

  bool _answering = false;

  /// Agrees or disputes the deposit statement: as whoever is signed in, or, with
  /// `party`, for a landlord or tenant handed this phone. A dispute asks for the reason
  /// first. The version shown goes with the answer, so a revision published meanwhile
  /// is refused rather than answered unread.
  Future<void> _answerStatement(
    SignedReport report,
    ReportAssessment assessment, {
    required bool agreed,
    StatementParty? party,
  }) async {
    String? reason;
    if (!agreed) {
      var draft = '';
      reason = await showKiviloDrawer<String>(
        context: context,
        builder: (context) => StatefulBuilder(
          builder: (context, setDrawerState) => KiviloDrawer(
            title: Text(
              party == null
                  ? t.disputeDeductions
                  : t.partyDisputesDeductions(party.name),
            ),
            content: TextField(
              autofocus: true,
              minLines: 3,
              maxLines: 6,
              maxLength: 2000,
              decoration: InputDecoration(
                labelText: t.disputeDeductionsLabel,
                helperText: t.disputeDeductionsHelper,
              ),
              onChanged: (value) => setDrawerState(() => draft = value),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context),
                child: Text(t.cancel),
              ),
              FilledButton(
                onPressed: draft.trim().isEmpty
                    ? null
                    : () => Navigator.pop(context, draft.trim()),
                child: Text(t.recordDispute),
              ),
            ],
          ),
        ),
      );
      if (reason == null) return;
    } else if (party != null) {
      final confirmed = await showKiviloDrawer<bool>(
        context: context,
        builder: (context) => KiviloDrawer(
          title: Text(t.handPhoneTo(party.name)),
          content: Text(
            t.agreeInPersonBody(
              party.name,
              t.partyRole(party.role).toLowerCase(),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: Text(t.cancel),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: Text(t.agreeDeductions),
            ),
          ],
        ),
      );
      if (confirmed != true) return;
    }
    if (!mounted) return;
    setState(() => _answering = true);
    try {
      await _api.answerDepositStatement(
        report.id,
        version: assessment.version,
        agreed: agreed,
        reason: reason,
        stakeholderId: party?.stakeholderId,
      );
      if (mounted) await _refresh();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _answering = false);
    }
  }

  Widget _statement(
    SignedReport report,
    ReportAssessment assessment,
    DepositStatement statement,
    int findingCount,
  ) {
    final text = Theme.of(context).textTheme;
    String amount(double value) => money(value, report.currency);
    Widget line(String label, String value, {bool bold = false}) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Text(label, style: bold ? text.titleSmall : text.bodyMedium),
          ),
          const SizedBox(width: 12),
          Text(value, style: bold ? text.titleSmall : text.bodyMedium),
        ],
      ),
    );
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(t.depositStatement, style: text.titleSmall),
            const SizedBox(height: 8),
            line(t.deposit, amount(statement.deposit)),
            line(
              t.deductionsLine(statement.deductedCount, findingCount),
              '-${amount(statement.deductions)}',
            ),
            const Divider(),
            line(
              statement.toReturn >= 0 ? t.toReturnToTenant : t.deductionsExceed,
              amount(statement.toReturn.abs()),
              bold: true,
            ),
            const SizedBox(height: 8),
            for (final response in statement.responses)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  [
                    '${response.name} (${t.partyRole(response.role).toLowerCase()}): ',
                    switch (response.answer) {
                      'AGREED' => t.answerAgreed,
                      'DISPUTED' => t.answerDisputed,
                      _ => t.answerNotYet,
                    },
                    if (response.inPerson) t.inPersonSuffix,
                    if (response.respondedAt != null)
                      ', ${shortDate(response.respondedAt!)}',
                    if (response.reason != null) '. "${response.reason}"',
                  ].join(),
                  style: text.bodySmall,
                ),
              ),
            const SizedBox(height: 6),
            Text(
              t.depositRecordsOnly,
              style: text.bodySmall?.copyWith(color: context.kivilo.inkSecondary),
            ),
            if (statement.answerAs != null) ...[
              const SizedBox(height: 12),
              OutlinedButton(
                onPressed: _answering
                    ? null
                    : () => _answerStatement(report, assessment, agreed: true),
                child: Text(_answering ? t.recording : t.iAgreeDeductions),
              ),
              const SizedBox(height: kiviloButtonGap),
              OutlinedButton(
                onPressed: _answering
                    ? null
                    : () => _answerStatement(report, assessment, agreed: false),
                child: Text(t.dispute),
              ),
            ],
            for (final party in statement.answerInPerson) ...[
              const SizedBox(height: 12),
              Text(
                t.inPersonParty(
                  t.partyRole(party.role).toLowerCase(),
                  party.name,
                ),
                style: text.labelLarge,
              ),
              const SizedBox(height: 6),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _answering
                          ? null
                          : () => _answerStatement(
                              report,
                              assessment,
                              agreed: true,
                              party: party,
                            ),
                      icon: const Icon(Icons.handshake_outlined),
                      label: Text(t.agrees),
                    ),
                  ),
                  const SizedBox(width: kiviloButtonGap),
                  Expanded(
                    child: OutlinedButton(
                      onPressed: _answering
                          ? null
                          : () => _answerStatement(
                              report,
                              assessment,
                              agreed: false,
                              party: party,
                            ),
                      child: Text(t.disputes),
                    ),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }

  Future<void> _sign(SignedReport report) async {
    final landlord = report.signAs == 'LANDLORD';
    final signed = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => SignatureScreen.own(
            signingRound: report.signingRound ?? 0,
          inspectionId: report.id,
          name: landlord ? report.landlord : report.tenant,
          role: landlord ? 'Landlord' : 'Tenant',
          savedSignature: SavedSignature(
            KiviloAuth.instance.currentUser!.id,
          ),
          api: _api,
        ),
      ),
    );
    if (signed == true && mounted) {
      await _refresh();
      final fresh = await _loading.fresh;
      if (mounted && fresh.status == 'COMPLETED') {
        unawaited(
          AppReviewPrompt.maybeRequest(trigger: ReviewTrigger.signedReport),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) => ProductScreen(
    screen: ProductScreenName.report,
    child: StreamBuilder<SignedReport>(
      initialData: _loading.latest,
      stream: _loading.stream,
      builder: (context, snapshot) {
        final report = snapshot.data;
        return Scaffold(
          appBar: AppBar(
            centerTitle: false,
            toolbarHeight: 72,
            title: PageContextTitle(
              title: report == null
                  ? t.report
                  : report.isCheckOut
                  ? t.checkOutReport
                  : t.checkInReport,
              contextLabel: report?.property ?? t.propertyReport,
            ),
          ),
          body: KiviloContent(
            maxWidth: 960,
            child: snapshot.hasError
                ? KiviloMessage(
                    icon: Icons.cloud_off_outlined,
                    title: 'Could not open this report',
                    body: plainError(snapshot.error!),
                    actionLabel: 'Try again',
                    onAction: _refresh,
                  )
                : report == null
                ? const KiviloListSkeleton(rows: 5)
                : RefreshIndicator(onRefresh: _refresh, child: _body(report)),
          ),
          bottomNavigationBar: report != null && report.signAs != null
              ? KiviloActionFooter(
                  child: FilledButton(
                    onPressed: () => _sign(report),
                    child: Text(
                      report.signAs == 'LANDLORD'
                          ? t.signAsLandlord
                          : t.signAsTenant,
                    ),
                  ),
                )
              : null,
        );
      },
    ),
  );

  Widget _body(SignedReport report) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final agreedAt = report.agreedAt;
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: kiviloScreenPadding,
      children: [
        Text(report.property, style: text.headlineMedium),
        if (report.standaloneMoveOut) const Text('Move-out observations. No Kivilo check-in was used for this tenancy.'),
        const SizedBox(height: 10),
        Align(
          alignment: Alignment.centerLeft,
          child: report.status == 'COMPLETED' && !report.signingClosedByAgent && agreedAt != null
              ? Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: kivilo.greenSoft,
                    borderRadius: BorderRadius.circular(99),
                  ),
                  child: Text(
                    t.signedByBoth(shortDate(agreedAt)),
                    style: TextStyle(
                      color: kivilo.green,
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                )
              : KiviloStatusPill(status: report.status),
        ),
        if (report.isAsIs) ...[
          const SizedBox(height: 14),
          KiviloNotice(
            tone: KiviloTone.warning,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  t.asIsBannerTitle,
                  style: text.titleSmall?.copyWith(
                    fontWeight: FontWeight.w600,
                    color: kivilo.amber,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  t.asIsBannerBody,
                  style: text.bodySmall?.copyWith(color: kivilo.amber),
                ),
              ],
            ),
          ),
        ],
        const SizedBox(height: 16),
        if (report.status == 'COMPLETED') ...[
          if (_canShare(report)) ...[
            FilledButton.icon(
              onPressed: _sharingWhatsApp
                  ? null
                  : () => _shareWhatsApp(report),
              icon: const KiviloWhatsAppIcon(size: 18),
              label: Text(t.shareOnWhatsApp),
            ),
            const SizedBox(height: kiviloButtonGap),
          ],
          Builder(
            builder: (context) {
              final hasHandover = !report.isCheckOut &&
                  report.signatures.any(
                    (signature) => signature.name == report.tenant,
                  );
              final pdfButton = OutlinedButton.icon(
                onPressed: _downloadingPdf ? null : () => _openPdf(report),
                icon: const Icon(Icons.description_outlined, size: 18),
                label: Text(
                  _downloadingPdf ? t.opening : t.viewPdf,
                  textAlign: TextAlign.center,
                ),
              );
              if (!hasHandover) return pdfButton;
              final handoverButton = OutlinedButton(
                onPressed: () => showTenantHandover(
                  context,
                  inspectionId: report.id,
                  api: _api,
                ),
                child: Text(t.tenantHandover, textAlign: TextAlign.center),
              );
              return LayoutBuilder(
                builder: (context, constraints) {
                  final textScale = MediaQuery.textScalerOf(context).scale(1.0);
                  final sideBySide =
                      constraints.maxWidth >= 340 && textScale <= 1.15;
                  if (sideBySide) {
                    return Row(
                      children: [
                        Expanded(child: handoverButton),
                        const SizedBox(width: 10),
                        Expanded(child: pdfButton),
                      ],
                    );
                  }
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      handoverButton,
                      const SizedBox(height: kiviloButtonGap),
                      pdfButton,
                    ],
                  );
                },
              );
            },
          ),
          const SizedBox(height: 16),
        ] else ...[
          if (!report.isCheckOut &&
              report.signatures.any(
                (signature) => signature.name == report.tenant,
              )) ...[
            OutlinedButton(
              onPressed: () => showTenantHandover(
                context,
                inspectionId: report.id,
                api: _api,
              ),
              child: Text(t.tenantHandover),
            ),
            const SizedBox(height: kiviloButtonGap),
          ],
          if (report.status == 'AWAITING_SIGNATURE' && _canShare(report)) ...[
            FilledButton.icon(
              onPressed: _sharingWhatsApp
                  ? null
                  : () => _shareWhatsApp(report),
              icon: const KiviloWhatsAppIcon(size: 18),
              label: Text(t.shareSigningLinkOnWhatsApp),
            ),
            const SizedBox(height: 16),
          ],
        ],
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: LayoutBuilder(
              builder: (context, constraints) {
                const gap = 12.0;
                final twoColumns = constraints.maxWidth >= 280;
                final factWidth = twoColumns
                    ? (constraints.maxWidth - gap) / 2
                    : constraints.maxWidth;
                return Wrap(
                  spacing: gap,
                  runSpacing: 14,
                  children: [
                    _fact(t.landlord, report.landlord, width: factWidth),
                    _fact(t.tenant, report.tenant, width: factWidth),
                    if (report.agent != null)
                      _fact(t.agent, report.agent!, width: factWidth),
                    _fact(
                      t.reportTenancyPeriod,
                      t.dateRange(
                        shortDate(report.startDate),
                        shortDate(report.endDate),
                      ),
                      width: factWidth,
                    ),
                    _fact(
                      t.inspected,
                      [
                        if (report.conductedAt != null)
                          shortDate(report.conductedAt!)
                        else
                          t.notRecorded,
                        if (report.conductedBy != null)
                          t.byName(report.conductedBy!),
                      ].join(' '),
                      width: factWidth,
                    ),
                  ],
                );
              },
            ),
          ),
        ),
        if (report.floorPlans.isNotEmpty) ...[
          const SizedBox(height: kiviloSectionGap),
          KiviloSectionHeading(
            title: t.floorPlansTitle,
            subtitle: t.floorPlanReportSubtitle,
          ),
          const SizedBox(height: kiviloHeadingGap),
          FloorPlanMapWidget(
            propertyId: '',
            floorPlans: report.floorPlans,
            canEdit: false,
            showActions: false,
          ),
        ],
        for (final room in report.rooms) ...[
          const SizedBox(height: kiviloSectionGap),
          KiviloSectionHeading(
            title: room.name,
            subtitle: t.itemCount(room.items.length),
          ),
          const SizedBox(height: kiviloHeadingGap),
          _items(room),
          if (room.photos.isNotEmpty) ...[
            const SizedBox(height: 10),
            _photos(room),
          ],
        ],
        const SizedBox(height: kiviloSectionGap),
        KiviloSectionHeading(title: report.signingClosedByAgent ? t.signatures : t.agreedAndSigned),
        const SizedBox(height: kiviloHeadingGap),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (
                  var index = 0;
                  index < report.signatures.length;
                  index++
                ) ...[
                  if (index > 0) const Divider(height: 28),
                  _signature(report.signatures[index]),
                ],
                if (report.signatures.isEmpty)
                  Text(report.signingClosedByAgent ? t.noSignatureRecorded : t.notCountersigned, style: text.bodyMedium),
              ],
            ),
          ),
        ),
        if (report.addenda.isNotEmpty) ...[
          const SizedBox(height: kiviloSectionGap),
          KiviloSectionHeading(
            title: report.isCheckOut ? t.checkOutUpdates : t.updatesSinceSigning,
            subtitle: report.isCheckOut ? t.checkOutUpdateDetail : t.updatesSinceSigningDetail,
          ),
          for (final addendum in report.addenda) ...[
            const SizedBox(height: 10),
            _addendum(addendum),
          ],
        ],
        if (report.isCheckOut && report.assessment != null) ...[
          const SizedBox(height: 28),
          _assessment(report, report.assessment!),
        ],
        const SizedBox(height: 28),
        Text(
          'Rooms and items in this report were written by the inspector from the '
          'photographs taken at the property and agreed by the people named above. '
          'The photographs are retained as the underlying evidence. Where a '
          'photograph carries marks, the inspector drew them to point out a detail; '
          'they are recorded separately and nothing has been painted onto the '
          'photograph itself.',
          style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
        ),
      ],
    );
  }

  Widget _fact(String label, String value, {required double width}) => SizedBox(
    width: width,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label.toUpperCase(),
          style: TextStyle(
            color: context.kivilo.inkSecondary,
            fontSize: 12,
            fontWeight: FontWeight.w600,
            letterSpacing: AppLanguage.locale.languageCode == 'en' ? 0.8 : 0.0,
          ),
        ),
        const SizedBox(height: 3),
        Text(value, style: Theme.of(context).textTheme.bodyMedium),
      ],
    ),
  );

  Widget _items(ReportRoom room) {
    final text = Theme.of(context).textTheme;
    if (room.items.isEmpty) {
      return Text(t.nothingRecordedInRoom, style: text.bodyMedium);
    }
    return Card(
      child: Column(
        children: [
          for (var index = 0; index < room.items.length; index++) ...[
            if (index > 0) const Divider(height: 1),
            Padding(
              padding: const EdgeInsets.all(14),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          room.items[index].quantity > 1
                              ? '${room.items[index].name} ×${room.items[index].quantity}'
                              : room.items[index].name,
                          style: text.titleSmall,
                        ),
                        if (room.items[index].identifier != null) ...[
                          const SizedBox(height: 2),
                          Text(
                            room.items[index].identifier!,
                            style: text.bodySmall?.copyWith(
                              fontFamily: 'monospace',
                            ),
                          ),
                        ],
                        if (room.items[index].meterReading != null) ...[
                          const SizedBox(height: 4),
                          Text(
                            t.readingValue(room.items[index].meterReading!),
                            style: text.bodySmall?.copyWith(
                              fontFamily: 'monospace',
                            ),
                          ),
                        ],
                        if (room.items[index].notes != null) ...[
                          const SizedBox(height: 4),
                          Text(
                            room.items[index].notes!,
                            style: text.bodyMedium,
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(width: 12),
                  Text(
                    itemConditionLabels[room.items[index].condition] ??
                        _titleCase(room.items[index].condition),
                    style: text.labelMedium?.copyWith(
                      color: context.kivilo.inkSecondary,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  /// A marked photo gets the full width, as on the shared report: a ring around a
  /// chip is useless at a third of a phone screen.
  Widget _photos(ReportRoom room) {
    final marked = room.photos.where((photo) => photo.marks.isNotEmpty);
    final plain = room.photos.where((photo) => photo.marks.isEmpty).toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final photo in marked) ...[
          GestureDetector(
            onTap: () => _view(photo, room.photos),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: MarkedNetworkPhoto(
                url: photo.url,
                annotations: photo.annotations,
              ),
            ),
          ),
          _caption(photo),
          const SizedBox(height: 10),
        ],
        if (plain.isNotEmpty)
          GridView.count(
            crossAxisCount: 3,
            mainAxisSpacing: 6,
            crossAxisSpacing: 6,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            children: [
              for (final photo in plain)
                GestureDetector(
                  onTap: () => _view(photo, room.photos),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: Image(
                      image: ResizeImage.resizeIfNeeded(
                        (MediaQuery.sizeOf(context).width /
                                3 *
                                MediaQuery.devicePixelRatioOf(context))
                            .round()
                            .clamp(240, 720),
                        null,
                        StoredNetworkImage(photo.posterUrl ?? photo.url),
                      ),
                      fit: BoxFit.contain,
                      semanticLabel: photo.note ?? t.roomPhoto(room.name),
                      errorBuilder: (_, _, _) =>
                          ColoredBox(color: context.kivilo.surface),
                    ),
                  ),
                ),
            ],
          ),
      ],
    );
  }

  Widget _caption(ReportPhoto photo) {
    final lines = [
      [?photo.note, t.areasMarked(photo.marks.length)].join(', '),
      for (var index = 0; index < photo.marks.length; index++)
        if (photo.marks[index]['note'] is String)
          '${index + 1}. ${photo.marks[index]['note']}',
    ];
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Text(
        lines.join('\n'),
        style: Theme.of(context).textTheme.bodySmall,
      ),
    );
  }

  Future<void> _view(ReportPhoto photo, List<ReportPhoto> all) {
    final photos = all.isEmpty ? [photo] : all;
    final initialIndex = photos.indexOf(photo);
    return openPhotoGallery(
      context,
      initialIndex: initialIndex < 0 ? 0 : initialIndex,
      allowSaveCopy: true,
      photos: [
        for (final item in photos)
          GalleryPhoto(
            url: item.url,
            posterUrl: item.posterUrl,
            annotations: item.annotations,
            title: item.note ?? t.photo,
          ),
      ],
    );
  }

  Widget _signature(ReportSignature signature) {
    Uint8List bytes = Uint8List(0);
    if (signature.imageData.isNotEmpty) {
      try {
        bytes = UriData.parse(signature.imageData).contentAsBytes();
      } on FormatException {
        bytes = Uint8List(0);
      }
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (bytes.isNotEmpty)
          SizedBox(
            height: 56,
            child: Image.memory(
              bytes,
              alignment: Alignment.centerLeft,
              semanticLabel: t.signatureOf(signature.name),
              frameBuilder: (_, child, _, _) => DecoratedBox(
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 4,
                  ),
                  child: child,
                ),
              ),
              errorBuilder: (_, _, _) => const SizedBox.shrink(),
            ),
          ),
        const SizedBox(height: 6),
        Text(signature.name, style: Theme.of(context).textTheme.titleSmall),
        Text(
          t.signedOn(shortDate(signature.signedAt)),
          style: Theme.of(context).textTheme.bodySmall,
        ),
      ],
    );
  }

  Widget _addendum(ReportAddendum addendum) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final pending = addendum.acknowledgedAt == null && addendum.dispute == null;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(
                color: kivilo.amberSoft,
                borderRadius: BorderRadius.circular(8),
              ),
              child: Text(
                [
                  t.updatedOn(
                    shortDate(addendum.effectiveDate),
                    addendum.number,
                  ),
                  if (addendum.dispute != null)
                    t.verdictDisputed
                  else if (pending)
                    t.pendingAcknowledgement,
                ].join(', '),
                style: TextStyle(
                  color: kivilo.amber,
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            const SizedBox(height: 10),
            Text(addendum.title, style: text.titleMedium),
            if (addendum.moveInDefect case final claim?) ...[
              const SizedBox(height: 6),
              Text(
                t.moveInConditionLine(
                  shortDate(claim.reportedAt),
                  calendarDate(claim.deadline),
                ),
                style: text.bodySmall,
              ),
            ],
            if (addendum.dispute case final dispute?) ...[
              const SizedBox(height: 8),
              Text(
                t.disputedByOn(
                  dispute.disputedBy,
                  shortDate(dispute.disputedAt),
                ),
                style: text.titleSmall,
              ),
              Text(dispute.reason),
              Text(t.disputedNoticeKept),
            ],
            if (addendum.reason != null) ...[
              const SizedBox(height: 4),
              Text(addendum.reason!, style: text.bodyMedium),
            ],
            const SizedBox(height: 4),
            Text(
              t.publishedByOn(
                addendum.publishedBy,
                shortDate(addendum.publishedAt),
              ),
              style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
            ),
            for (final entry in addendum.entries) ...[
              const Divider(height: 24),
              Text(
                addendum.isMoveInDefect
                    ? t.conditionReported(
                        entry.name ?? entry.targetName ?? t.itemFallback,
                      )
                    : entry.heading,
                style: text.titleSmall,
              ),
              Text(
                entry.roomName,
                style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
              ),
              if (!addendum.isMoveInDefect &&
                  entry.change == 'REPLACED' &&
                  entry.targetIdentifier != null)
                Text(
                  t.wasValue(entry.targetIdentifier!),
                  style: text.bodySmall?.copyWith(fontFamily: 'monospace'),
                ),
              if (entry.identifier != null)
                Text(
                  entry.identifier!,
                  style: text.bodySmall?.copyWith(fontFamily: 'monospace'),
                ),
              if (entry.condition != null)
                Text(
                  itemConditionLabels[entry.condition!] ??
                      _titleCase(entry.condition!),
                  style: text.labelMedium,
                ),
              if (entry.notes != null) ...[
                const SizedBox(height: 4),
                Text(entry.notes!, style: text.bodyMedium),
              ],
              if (entry.maintenanceTitle != null)
                Text(
                  t.fromRepairRecord(entry.maintenanceTitle!),
                  style: text.bodySmall,
                ),
              if (entry.photos.isNotEmpty) ...[
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    for (var i = 0; i < entry.photos.length; i++)
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          InkWell(
                            borderRadius: BorderRadius.circular(8),
                            onTap: () => openPhotoGallery(
                              context,
                              initialIndex: i,
                              allowSaveCopy: false,
                              photos: [
                                for (final p in entry.photos)
                                  GalleryPhoto(
                                    url: p.url,
                                    posterUrl: p.posterUrl,
                                    annotations: p.annotations,
                                    title: p.note ?? p.label ?? entry.heading,
                                  ),
                              ],
                            ),
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(8),
                              child: SizedBox(
                                width: 96,
                                height: 96,
                                child: MarkedNetworkPhoto(
                                  url: entry.photos[i].posterUrl ??
                                      entry.photos[i].url,
                                  annotations: entry.photos[i].annotations,
                                  semanticLabel:
                                      entry.photos[i].note ?? entry.heading,
                                ),
                              ),
                            ),
                          ),
                          if (entry.photos[i].label != null)
                            Text(entry.photos[i].label!, style: text.bodySmall),
                        ],
                      ),
                  ],
                ),
              ],
            ],
            const Divider(height: 24),
            for (final ack in addendum.acknowledgements)
              Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Row(
                  children: [
                    Icon(
                      ack.acknowledgedAt == null
                          ? Icons.schedule_rounded
                          : Icons.check_circle_outline,
                      size: 16,
                      color: ack.acknowledgedAt == null
                          ? kivilo.amber
                          : kivilo.green,
                    ),
                    const SizedBox(width: 6),
                    Expanded(child: Text(ack.status, style: text.bodySmall)),
                  ],
                ),
              ),
            if (addendum.acknowledgeInPerson && !addendum.isMoveInDefect)
              for (final ack in addendum.acknowledgements)
                if (ack.acknowledgedAt == null && ack.stakeholderId != null)
                  Padding(
                    padding: const EdgeInsets.only(top: kiviloButtonGap),
                    child: OutlinedButton.icon(
                      onPressed: _acknowledging == null
                          ? () => _acknowledgeInPerson(addendum, ack)
                          : null,
                      icon: const Icon(Icons.handshake_outlined),
                      label: Text(
                        t.inPersonParty(t.partyRole(ack.role), ack.name),
                      ),
                    ),
                  ),
            if (addendum.acknowledgeAs != null) ...[
              const SizedBox(height: kiviloButtonGap),
              OutlinedButton(
                onPressed: _acknowledging == null
                    ? () => _acknowledge(addendum)
                    : null,
                child: Text(
                  _acknowledging == addendum.id
                      ? t.recording
                      : addendum.isMoveInDefect
                      ? t.agreePresentAtMoveIn
                      : t.acknowledgeUpdate,
                ),
              ),
            ],
            if (addendum.disputeAs == 'LANDLORD') ...[
              const SizedBox(height: kiviloButtonGap),
              OutlinedButton(
                onPressed: _acknowledging == null
                    ? () => _dispute(addendum)
                    : null,
                child: Text(t.disputeMoveIn),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _assessment(SignedReport report, ReportAssessment assessment) {
    final text = Theme.of(context).textTheme;
    final liable = assessment.findings.where(
      (finding) => finding.verdict == 'TENANT_LIABLE',
    );
    final claim = liable.fold<double>(
      0,
      (sum, finding) => sum + (double.tryParse(finding.estimatedCost ?? '') ?? 0),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        KiviloSectionHeading(
          title: t.checkOutAssessment,
          subtitle: t.assessmentVersionLine(
            assessment.version,
            shortDate(assessment.publishedAt),
          ),
        ),
        const SizedBox(height: kiviloHeadingGap),
        if (assessment.summary != null) ...[
          Text(assessment.summary!, style: text.bodyMedium),
          const SizedBox(height: 10),
        ],
        if (assessment.statement != null)
          _statement(
            report,
            assessment,
            assessment.statement!,
            assessment.findings.length,
          )
        else
          Text(
            '${liable.length} of ${assessment.findings.length} findings assess '
            'tenant liability, totalling ${money(claim, report.currency)} against a '
            'deposit of ${currencySymbol(report.currency)}${report.deposit}.',
            style: text.bodyMedium,
          ),
        const SizedBox(height: 10),
        for (final finding in assessment.findings)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Text(finding.itemLabel, style: text.titleSmall),
                      ),
                      const SizedBox(width: 12),
                      Text(
                        [
                          _verdict(finding.verdict),
                          if (finding.estimatedCost != null)
                            '${currencySymbol(report.currency)}${finding.estimatedCost}',
                        ].join(', '),
                        style: text.labelMedium?.copyWith(
                          color: context.kivilo.inkSecondary,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(finding.rationale, style: text.bodyMedium),
                  if (finding.photos.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    Text(t.findingPhotos, style: text.labelMedium),
                    const SizedBox(height: 6),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        for (final photo in finding.photos)
                          SizedBox(
                            width: 160,
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Semantics(
                                  button: true,
                                  label: t.openFindingPhoto(
                                    photo.note ?? t.photo,
                                  ),
                                  child: InkWell(
                                    onTap: () => _viewFindingPhoto(
                                      photo,
                                      finding.photos,
                                    ),
                                    child: SizedBox(
                                      height: 120,
                                      child: MarkedNetworkPhoto(
                                        url: photo.posterUrl ?? photo.url,
                                        annotations: photo.annotations,
                                        fit: BoxFit.contain,
                                      ),
                                    ),
                                  ),
                                ),
                                if (photo.note != null)
                                  Padding(
                                    padding: const EdgeInsets.only(top: 4),
                                    child: Text(
                                      photo.note!,
                                      style: text.bodySmall,
                                    ),
                                  ),
                              ],
                            ),
                          ),
                      ],
                    ),
                  ],
                  if (finding.maintenanceTitle != null) ...[
                    const SizedBox(height: 10),
                    Text(
                      t.maintenanceRecord(finding.maintenanceTitle!),
                      style: text.labelMedium,
                    ),
                    const SizedBox(height: 6),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: [
                        for (var i = 0; i < finding.evidenceImages.length; i++)
                          InkWell(
                            borderRadius: BorderRadius.circular(8),
                            onTap: () => openPhotoGallery(
                              context,
                              initialIndex: i,
                              allowSaveCopy: false,
                              photos: [
                                for (final image in finding.evidenceImages)
                                  GalleryPhoto(
                                    url: image.url,
                                    annotations: image.annotations,
                                    title: finding.maintenanceTitle ?? t.photo,
                                  ),
                              ],
                            ),
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(8),
                              child: SizedBox(
                                width: 96,
                                height: 96,
                                child: MarkedNetworkPhoto(
                                  url: finding.evidenceImages[i].url,
                                  annotations:
                                      finding.evidenceImages[i].annotations,
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ),
      ],
    );
  }

  Future<void> _viewFindingPhoto(ReportPhoto photo, List<ReportPhoto> all) {
    final photos = all.isEmpty ? [photo] : all;
    final initialIndex = photos.indexOf(photo);
    return openPhotoGallery(
      context,
      initialIndex: initialIndex < 0 ? 0 : initialIndex,
      allowSaveCopy: false,
      photos: [
        for (final item in photos)
          GalleryPhoto(
            url: item.url,
            posterUrl: item.posterUrl,
            annotations: item.annotations,
            title: item.note ?? t.findingPhoto,
          ),
      ],
    );
  }
}

String _titleCase(String value) => value.isEmpty
    ? ''
    : value[0] + value.substring(1).toLowerCase().replaceAll('_', ' ');

String _verdict(String verdict) => switch (verdict) {
  'TENANT_LIABLE' => t.verdictTenantLiable,
  'FAIR_WEAR' => t.basisFairWear,
  'DISPUTED' => t.verdictDisputed,
  _ => t.verdictUndecided,
};
