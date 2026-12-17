import 'dart:async';
import 'dart:convert';
import 'dart:io';
import '../ui/save_photo_copy.dart';
import '../l10n/l10n.dart';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:path_provider/path_provider.dart';

import '../models/agency.dart';
import '../models/agreement_extract.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/capture_queue.dart';
import '../services/capture_store.dart';
import '../services/play_billing.dart';
import '../services/read_cache.dart';
import '../services/store_billing.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_theme.dart';
import 'billing_screen.dart';
import 'supporting_documents_screen.dart';

class MoveOutScreen extends StatefulWidget {
  const MoveOutScreen({
    super.key,
    required this.api,
    this.agency,
    required this.country,
    this.initialAddress,
    this.propertyId,
    this.postalCode,
    this.propertyType,
    this.cache,
    this.queue,
    this.billing,
    this.initialAgreement,
    this.initialAgreementFiles,
  });
  final Api api;
  final AgencySummary? agency;
  final String country;
  final String? initialAddress;
  final String? propertyId;
  final String? postalCode;
  final String? propertyType;
  final ReadCache? cache;
  final CaptureQueue? queue;
  final StoreBilling? billing;
  final AgreementExtractResult? initialAgreement;
  final List<XFile>? initialAgreementFiles;
  @override
  State<MoveOutScreen> createState() => _MoveOutScreenState();
}

class _MoveOutScreenState extends State<MoveOutScreen> {
  late final cache = widget.cache ?? ReadCache();
  late final owner = cache.ownerId;
  late final queue = widget.queue ?? CaptureQueue();
  final form = GlobalKey<FormState>();
  late final supportDirectory = getApplicationSupportDirectory();
  late String visitId = newCaptureId();
  String? reportId, visitedAt;
  String step = 'address', address = '', term = '';
  List<Map<String, dynamic>> targets = [], issues = [];
  Map<String, dynamic>? editing, pickerIntent;
  Map<String, String> details = {};
  List<PendingCapture> photos = [];
  bool busy = false, loaded = false;
  String? error, targetError;
  bool _upgradeableError = false;
  Future<void> writes = Future.value();

  StoreBilling? get _billing =>
      widget.billing ?? AppleBilling.current ?? PlayBilling.current;

  Future<void> _openUpgrade() async {
    final billing = _billing;
    if (billing == null || !mounted) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => BillingScreen(
          api: widget.api,
          billing: billing,
          initialWorkspace: widget.agency?.id ?? 'personal',
        ),
      ),
    );
    if (mounted) {
      setState(() {
        error = null;
        _upgradeableError = false;
      });
    }
  }

  void _applyInitialAgreementDetails() {
    final extracted = widget.initialAgreement?.extracted;
    if (extracted == null) return;
    void fill(String fieldKey, String? value) {
      if ((details[fieldKey] ?? '').trim().isEmpty &&
          value != null &&
          value.trim().isNotEmpty) {
        details[fieldKey] = value.trim();
      }
    }

    if (address.trim().isEmpty && extracted.addressLine1 != null) {
      address = [
        if (extracted.unit != null) extracted.unit!,
        extracted.addressLine1!,
      ].join(', ');
    }
    fill('postalCode', extracted.postalCode);
    if (extracted.propertyType != null) {
      final allowed = widget.country == 'SG'
          ? const {'HDB', 'PRIVATE_NON_LANDED', 'LANDED', 'COMMERCIAL'}
          : const {'PRIVATE_NON_LANDED', 'LANDED', 'COMMERCIAL'};
      if (allowed.contains(extracted.propertyType)) {
        fill('propertyType', extracted.propertyType);
      }
    }
    fill('landlordName', extracted.landlordName);
    fill('landlordEmail', extracted.landlordEmail);
    fill('tenantName', extracted.tenantName);
    fill('tenantEmail', extracted.tenantEmail);
    if (AgreementExtractedData.parseIsoDate(extracted.startDate) != null) {
      fill('startDate', extracted.startDate);
    }
    if (AgreementExtractedData.parseIsoDate(extracted.endDate) != null) {
      fill('endDate', extracted.endDate);
    }
    fill(
      'monthlyRent',
      AgreementExtractedData.formatAmount(extracted.monthlyRent),
    );
    fill('deposit', AgreementExtractedData.formatAmount(extracted.deposit));
  }

  Future<void> _attachInitialAgreement(String inspectionId) async {
    final files = widget.initialAgreementFiles;
    if (files == null || files.isEmpty) return;
    if (files.length > 1) {
      if (mounted) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          const SnackBar(
            content: Text(
              'Saved. Upload the full PDF agreement in Supporting documents when ready.',
            ),
          ),
        );
      }
      return;
    }
    var attached = false;
    try {
      String? tenancyId = term.isNotEmpty ? term : null;
      if (tenancyId == null) {
        final detail = await widget.api.inspection(inspectionId);
        tenancyId = detail.tenancyRecordId;
      }
      if (tenancyId != null && tenancyId.isNotEmpty) {
        attached = await widget.api.attachAgreementFileBestEffort(
          tenancyId: tenancyId,
          file: files.first,
          clientId: newCaptureId(),
          ownerId: owner,
        );
      }
    } catch (e) {
      debugPrint('Could not attach initial agreement to check-out: $e');
    }
    if (!attached && mounted) {
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(
        const SnackBar(
          content: Text(
            'Saved. Attach the agreement PDF in Supporting documents when ready.',
          ),
        ),
      );
    }
  }
  String get key =>
      'move-out-visit:${widget.agency?.id ?? 'personal'}:${widget.propertyId ?? 'new'}';
  String get stage => 'move-out-draft:$visitId';
  Map<String, dynamic>? get selected =>
      targets.where((t) => t['id'] == term).firstOrNull;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  @override
  void dispose() {
    if (widget.queue == null) unawaited(queue.close());
    super.dispose();
  }

  Future<void> _load() async {
    try {
      if (owner == null) throw StateError('Sign in to save your walkthrough.');
      final data = await cache.readForOwner(owner!, key);
      if (!mounted) return;
      if (data is Map) {
        visitId = data['id'];
        address = data['address'];
        term = data['term'];
        step = data['step'];
        reportId = data['reportId'];
        visitedAt = data['visitedAt'];
        details = Map<String, String>.from(data['details']);
        issues = (data['issues'] as List)
            .map((i) => Map<String, dynamic>.from(i))
            .toList();
        editing = data['editing'] == null
            ? null
            : Map<String, dynamic>.from(data['editing']);
        pickerIntent = data['picker'];
        photos = (await queue.forRoom(
          stage,
          owner!,
        )).where((p) => !p.deleteRequested).toList();
        if (pickerIntent != null) await _recoverPicked();
      }
      if (address.trim().isEmpty &&
          widget.initialAddress != null &&
          widget.initialAddress!.trim().isNotEmpty) {
        address = widget.initialAddress!.trim();
      }
      if (widget.propertyId != null) {
        if ((details['postalCode'] ?? '').isEmpty &&
            (widget.postalCode ?? '').isNotEmpty) {
          details['postalCode'] = widget.postalCode!;
        }
        if ((details['propertyType'] ?? '').isEmpty &&
            (widget.propertyType ?? '').isNotEmpty) {
          details['propertyType'] = widget.propertyType!;
        }
        if (data is! Map && step == 'address' && address.trim().isNotEmpty) {
          step = 'walk';
          visitedAt = DateTime.now().toUtc().toIso8601String();
        }
      }
      _applyInitialAgreementDetails();
      if (!mounted) return;
      setState(() => loaded = true);
      if (widget.propertyId == null) {
        try {
          final rows = await widget.api.moveOutTargets(widget.agency?.id);
          if (mounted) setState(() => targets = rows);
        } catch (_) {
          if (mounted) {
            setState(
              () => targetError =
                  'Connect to see existing tenancies. You can start a new address here.',
            );
          }
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          error = plainError(e);
          _upgradeableError = isPlanLimitError(e) || isQuotaUpgradeError(e);
        });
      }
    }
  }

  Future<void> _persist() {
    final encoded = jsonEncode({
      'id': visitId,
      'address': address,
      'term': term,
      'step': step,
      'reportId': reportId,
      'visitedAt': visitedAt,
      'issues': issues,
      'editing': editing,
      'details': details,
      'picker': pickerIntent,
    });
    final write = writes.then((_) async {
      if (owner == null ||
          owner != cache.ownerId ||
          !await cache.writeForOwner(owner!, key, jsonDecode(encoded))) {
        throw StateError(
          'Could not save on this device. Retry before leaving the visit.',
        );
      }
    });
    writes = write.catchError((Object e) {
      if (mounted) setState(() => error = plainError(e));
    });
    return write;
  }

  void _change(VoidCallback change) {
    setState(change);
    unawaited(
      _persist().catchError((Object _) {}),
    ); // The write chain shows the failure.
  }

  Future<void> _run(Future<void> Function() task) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
      _upgradeableError = false;
    });
    try {
      await _persist();
      if (pickerIntent != null) await _recoverPicked();
      await task();
    } catch (e) {
      if (mounted) {
        setState(() {
          error = plainError(e);
          _upgradeableError = isPlanLimitError(e) || isQuotaUpgradeError(e);
        });
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _begin() async {
    if (term.isNotEmpty && selected == null) {
      throw StateError('Connect to open this tenancy.');
    }
    final existing = selected?['checkOutId'] as String?;
    final baseline = selected?['baselineId'] as String?;
    if (existing != null || baseline != null) {
      final id = existing ?? await widget.api.startCheckOut(baseline!);
      await cache.deleteForOwner(owner!, key);
      if (mounted) Navigator.pop(context, id);
      return;
    }
    address = (selected?['address'] as String?) ?? address.trim();
    step = 'walk';
    visitedAt = DateTime.now().toUtc().toIso8601String();
    await _persist();
  }

  Future<void> _recoverPicked() async {
    final intent = pickerIntent!;
    if (intent['path'] == null && Platform.isAndroid) {
      final lost = await ImagePicker().retrieveLostData();
      if (lost.exception != null) throw lost.exception!;
      final file = lost.files?.firstOrNull;
      if (file != null) {
        intent['path'] = file.path;
        await _persist();
      }
    }
    if (intent['path'] != null) {
      await _storePicked();
    } else {
      pickerIntent = null;
      await _persist();
    }
  }

  Future<void> _storePicked() async {
    final intent = pickerIntent!;
    final path = intent['path'] as String;
    final ext = path.split('.').last.toLowerCase();
    const mime = {
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg',
      'png': 'image/png',
      'webp': 'image/webp',
      'heic': 'image/heic',
      'heif': 'image/heif',
    };
    final store = CaptureStore(
      queue: queue,
      root: await getApplicationSupportDirectory(),
    );
    if (await queue.byClientId(intent['id']) == null) {
      await store.save(
        source: File(path),
        ownerId: owner!,
        inspectionId: stage,
        roomId: stage,
        itemId: intent['issue'],
        kind: 'PHOTO',
        extension: ext,
        mimeType: mime[ext] ?? 'image/jpeg',
        clientId: intent['id'],
      );
    }
    photos = (await queue.forRoom(
      stage,
      owner!,
    )).where((p) => !p.deleteRequested).toList();
    pickerIntent = null;
    await _persist();
  }

  Future<bool> _deleteDraftPhoto(PendingCapture photo) async {
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: Text(t.deletePhotoTitle),
        content: Text(t.thisRemovesItFromTheRoomAnd),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(t.cancel),
          ),
          FilledButton(
            style: kiviloDangerFilled,
            onPressed: () => Navigator.pop(context, true),
            child: Text(t.delete),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return false;
    await _run(() async {
      await queue.requestDelete(photo.id);
      photos = (await queue.forRoom(
        stage,
        owner!,
      )).where((p) => !p.deleteRequested).toList();
    });
    return true;
  }

  Future<void> _deleteIssue(Map<String, dynamic> target) async {
    final issuePhotos = photos
        .where((photo) => photo.itemId == target['id'])
        .toList();
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: const Text('Delete this issue?'),
        content: Text(
          issuePhotos.isNotEmpty
              ? 'This removes the issue and its draft photos from this device.'
              : 'This removes the issue from this walkthrough.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(t.cancel),
          ),
          FilledButton(
            style: kiviloDangerFilled,
            onPressed: () => Navigator.pop(context, true),
            child: Text(t.delete),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await _run(() async {
      for (final photo in issuePhotos) {
        await queue.requestDelete(photo.id);
      }
      issues.removeWhere((i) => i['id'] == target['id']);
      if (editing?['id'] == target['id']) editing = null;
      photos = (await queue.forRoom(
        stage,
        owner!,
      )).where((p) => !p.deleteRequested).toList();
      await _persist();
    });
  }

  Future<void> _discardDraft() async {
    final hasWork = issues.isNotEmpty || photos.isNotEmpty;
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: const Text('Discard draft?'),
        content: Text(
          hasWork
              ? 'Saved issues and draft photos on this device will be removed.'
              : 'This clears your current walkthrough draft.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(t.cancel),
          ),
          FilledButton(
            style: kiviloDangerFilled,
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Discard draft'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await _run(() async {
      for (final photo in photos) {
        await queue.requestDelete(photo.id);
      }
      await cache.deleteForOwner(owner!, key);
      if (widget.propertyId != null) {
        if (mounted) Navigator.pop(context);
        return;
      }
      visitId = newCaptureId();
      step = 'address';
      term = '';
      address = (widget.initialAddress ?? '').trim();
      visitedAt = null;
      reportId = null;
      editing = null;
      pickerIntent = null;
      issues.clear();
      details.clear();
      photos = [];
    });
  }

  Future<void> _viewDraftPhoto(PendingCapture photo) async {
    final root = await supportDirectory;
    if (!mounted) return;
    final file = File('${root.path}/${photo.relativePath}');
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (viewerContext) => Scaffold(
          backgroundColor: Colors.black,
          appBar: AppBar(
            title: Text(t.photo),
            actions: [
              IconButton(
                onPressed: () async {
                  if (await _deleteDraftPhoto(photo) &&
                      viewerContext.mounted) {
                    Navigator.pop(viewerContext);
                  }
                },
                icon: const Icon(Icons.delete_outline),
                tooltip: t.delete,
              ),
            ],
          ),
          body: Center(
            child: InteractiveViewer(
              child: Image.file(file, fit: BoxFit.contain),
            ),
          ),
          bottomNavigationBar: SafeArea(
            child: SavePhotoCopy(bytes: file.readAsBytes, onDark: true),
          ),
        ),
      ),
    );
  }

  Future<void> _pick(ImageSource source) async {
    if (pickerIntent != null) {
      await _recoverPicked();
      return;
    }
    pickerIntent = {'issue': editing!['id'], 'id': newCaptureId()};
    await _persist();
    final file = await ImagePicker().pickImage(
      source: source,
      maxWidth: evidencePhotoEdge,
      maxHeight: evidencePhotoEdge,
      imageQuality: 92,
    );
    if (file == null) {
      pickerIntent = null;
      await _persist();
      return;
    }
    pickerIntent!['path'] = file.path;
    await _persist();
    await _storePicked();
  }

  Future<void> _finish() async {
    if (owner != cache.ownerId) {
      throw StateError('Sign in to the account that started this visit.');
    }
    final savedIssueIds = issues.map((i) => i['id']).toSet();
    final visit = {
      'issues': issues,
      'visitedAt': ?visitedAt,
      'noIssues': issues.isEmpty,
      'photoIds': photos
          .where((p) => p.clientId != null && savedIssueIds.contains(p.itemId))
          .map((p) => p.clientId!)
          .toList(),
    };
    final id =
        reportId ??
        (term.isNotEmpty
            ? await widget.api.saveTenancyMoveOut(term, visitId, visit)
            : await widget.api.createInspection({
                ...details,
                if (widget.propertyId != null) 'propertyId': widget.propertyId,
                'country': widget.country,
                'clientId': visitId,
                if (widget.agency != null) 'agencyId': widget.agency!.id,
                'line1': address,
                'postalCode': details['postalCode'] ?? widget.postalCode ?? '',
                'propertyType':
                    details['propertyType'] ??
                    widget.propertyType ??
                    'PRIVATE_NON_LANDED',
                'landlordEmail': (details['landlordEmail'] ?? '').trim().isEmpty
                    ? null
                    : details['landlordEmail']!.trim(),
                'tenantEmail': (details['tenantEmail'] ?? '').trim().isEmpty
                    ? null
                    : details['tenantEmail']!.trim(),
                'monthlyRent': details['monthlyRent'] ?? '',
                'deposit': details['deposit'] ?? '',
                'preservesBlankAmounts': true,
                'moveOut': visit,
              }));
    reportId = id;
    await _persist();
    await queue.attachMoveOutPhotos(owner!, stage, id);
    await cache.deleteForOwner(owner!, key);
    await _attachInitialAgreement(id);
    if (mounted) Navigator.pop(context, id);
  }

  bool _valid() {
    final invalid = form.currentState!.validateGranularly();
    if (invalid.isEmpty) return true;
    final first = invalid.first;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (first.mounted) {
        Scrollable.ensureVisible(first.context, alignment: 0.2);
      }
    });
    return false;
  }

  Widget _field(
    String name,
    String label,
    String value,
    ValueChanged<String> changed, {
    bool required = true,
    int? max,
    int lines = 1,
    TextInputType? keyboard,
  }) {
    return TextFormField(
      key: ValueKey('$step-$name'),
      initialValue: value,
      onChanged: (v) => _change(() => changed(v)),
      maxLength: max,
      maxLines: lines,
      keyboardType: keyboard,
      decoration: InputDecoration(labelText: label),
      autovalidateMode: AutovalidateMode.onUserInteraction,
      validator: (v) {
        final text = (v ?? '').trim();
        if (text.isEmpty) return required ? 'Enter $label' : null;
        if (keyboard == TextInputType.emailAddress &&
            !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(text)) {
          return 'Enter a valid email address';
        }
        if (name == 'postalCode' &&
            widget.country == 'MY' &&
            !RegExp(r'^\d{5}$').hasMatch(text)) {
          return 'Enter a five-digit postcode';
        }
        if (name == 'deposit' &&
            !RegExp(r'^\d{1,8}(\.\d{1,2})?$').hasMatch(text)) {
          return 'Enter a deposit amount with up to two decimal places';
        }
        return null;
      },
    );
  }

  Widget _date(String name, String label) {
    final start = DateTime.tryParse(details['startDate'] ?? '');
    return FormField<String>(
      key: ValueKey(name),
      initialValue: details[name],
      autovalidateMode: AutovalidateMode.onUserInteraction,
      validator: (value) {
        if (value == null) return 'Choose the ${label.toLowerCase()} date';
        if (name == 'endDate' &&
            start != null &&
            !DateTime.parse(value).isAfter(start)) {
          return 'Choose an end date after the tenancy start';
        }
        return null;
      },
      builder: (field) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          OutlinedButton(
            onPressed: () async {
              final now = DateTime.now();
              final first = name == 'endDate' && start != null
                  ? DateTime(start.year, start.month, start.day + 1)
                  : DateTime(1970);
              final initial = DateTime.tryParse(field.value ?? '') ?? now;
              final clampedInitial = initial.isBefore(first) ? first : initial;
              final baseLast = DateTime(now.year + 30, 12, 31);
              final last = first.isAfter(baseLast) ? first : baseLast;
              final effectiveLast = clampedInitial.isAfter(last)
                  ? clampedInitial
                  : last;
              final day = await showDatePicker(
                context: context,
                initialDate: clampedInitial,
                firstDate: first,
                lastDate: effectiveLast,
              );
              if (day == null || !mounted || !field.mounted) return;
              final value = day.toIso8601String().substring(0, 10);
              field.didChange(value);
              _change(() => details[name] = value);
            },
            child: Text(
              '$label: ${field.value ?? 'Choose date'}',
              style: const TextStyle(
                fontFeatures: [FontFeature.tabularFigures()],
              ),
            ),
          ),
          if (field.hasError)
            Semantics(
              liveRegion: true,
              child: Text(
                field.errorText!,
                style: TextStyle(color: context.kivilo.red),
              ),
            ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final issue = editing;
    return Scaffold(
      appBar: AppBar(
        title: Text(switch (step) {
          'walk' => issue == null ? 'Walkthrough' : 'Record an issue',
          'details' => 'Review check-out',
          _ => 'Start check-out',
        }),
      ),
      body: SafeArea(
        child: Form(
          key: form,
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Text(
                '${widget.agency?.name ?? t.workNoTeam}, Check-out',
                style: Theme.of(context).textTheme.bodySmall,
              ),
              const SizedBox(height: 12),
              if (error != null && !loaded)
                Text(
                  error!,
                  style: TextStyle(color: kivilo.red),
                ),
              SizedBox(
                height: 4,
                child: !loaded && error == null
                    ? const LinearProgressIndicator()
                    : null,
              ),
              if (loaded)
                AbsorbPointer(
                  absorbing: busy,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    spacing: 12,
                    children: [
                      if (reportId != null) ...[
                        const Text(
                          'Check-out saved. Finish attaching the photos saved on this device.',
                        ),
                        FilledButton(
                          onPressed: () => _run(_finish),
                          child: const Text('Continue to report'),
                        ),
                      ] else if (step == 'address') ...[
                        if (targetError != null) Text(targetError!),
                        if (targets.isNotEmpty)
                          KiviloSelectField<String>(
                            value: targets.any((t) => t['id'] == term)
                                ? term
                                : '',
                            label: 'Tenancy',
                            options: [
                              const KiviloSelectOption(
                                value: '',
                                label: 'New address',
                              ),
                              for (final t in targets)
                                KiviloSelectOption(
                                  value: t['id'] as String,
                                  label:
                                      "${t['address']}, ${t['tenant']}, ${t['end']}",
                                ),
                            ],
                            onChanged: (v) => _change(() => term = v),
                          ),
                        if (term.isEmpty)
                          _field(
                            'address',
                            'Property address and unit',
                            address,
                            (v) => address = v,
                          ),
                        Text(
                          selected?['checkOutId'] != null
                              ? 'Open the existing check-out.'
                              : selected?['baselineId'] != null
                              ? 'The signed check-in is available for this visit.'
                              : 'You can start with a paper check-in or no previous record.',
                        ),
                        FilledButton(
                          onPressed: () {
                            if (_valid()) _run(_begin);
                          },
                          child: Text(
                            selected?['checkOutId'] != null
                                ? 'Open check-out'
                                : 'Start walkthrough',
                          ),
                        ),
                        if (selected?['baselineId'] == null)
                          KiviloNotice(
                            tone: KiviloTone.info,
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Text(
                                  t.priorConditionReportTitle,
                                  style: Theme.of(context).textTheme.titleMedium,
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  t.priorConditionReportMoveOutHint,
                                  style: Theme.of(context).textTheme.bodyMedium,
                                ),
                                if (term.isNotEmpty) ...[
                                  const SizedBox(height: 10),
                                  OutlinedButton.icon(
                                    onPressed: busy
                                        ? null
                                        : () => Navigator.of(context).push<void>(
                                            MaterialPageRoute(
                                              builder: (_) =>
                                                  SupportingDocumentsScreen(
                                                    tenancyId: term,
                                                    api: widget.api,
                                                  ),
                                            ),
                                          ),
                                    icon: const Icon(Icons.description_outlined),
                                    label: Text(t.attachPriorConditionReport),
                                  ),
                                ],
                              ],
                            ),
                          ),
                      ] else ...[
                        Text(
                          address,
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        if (step == 'walk' && issue != null) ...[
                          _field(
                            'label',
                            'What did you find?',
                            issue['label'],
                            (v) => issue['label'] = v,
                            max: 160,
                          ),
                          KiviloSelectField<String>(
                            value: issue['change'],
                            label: 'Type',
                            options: const [
                              KiviloSelectOption(
                                value: 'DAMAGE',
                                label: 'Damage',
                              ),
                              KiviloSelectOption(
                                value: 'MISSING',
                                label: 'Missing item',
                              ),
                              KiviloSelectOption(value: 'WEAR', label: 'Wear'),
                            ],
                            onChanged: (v) =>
                                _change(() => issue['change'] = v),
                          ),
                          _field(
                            'note',
                            'Evidence note (optional)',
                            issue['note'],
                            (v) => issue['note'] = v,
                            required: false,
                            max: 1000,
                            lines: 3,
                          ),
                          KiviloButtonRow(
                            spacing: 10,
                            stackBelowWidth: 260,
                            children: [
                              OutlinedButton(
                                onPressed: () =>
                                    _run(() => _pick(ImageSource.camera)),
                                child: const Text(
                                  'Take photo',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                              OutlinedButton(
                                onPressed: () =>
                                    _run(() => _pick(ImageSource.gallery)),
                                child: const Text(
                                  'Choose photo',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            ],
                          ),
                          Text(
                            "${photos.where((p) => p.itemId == issue['id']).length} photos saved on this device",
                          ),
                          if (photos.any((p) => p.itemId == issue['id']))
                            FutureBuilder<Directory>(
                              future: supportDirectory,
                              builder: (context, snapshot) {
                                final root = snapshot.data;
                                if (root == null) {
                                  return const SizedBox.shrink();
                                }
                                return Wrap(
                                  spacing: 8,
                                  runSpacing: 8,
                                  children: [
                                    for (final (index, photo)
                                        in photos
                                            .where(
                                              (p) => p.itemId == issue['id'],
                                            )
                                            .indexed)
                                      Semantics(
                                        label: '${t.photo} ${index + 1}',
                                        child: Column(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            InkWell(
                                              onTap: () =>
                                                  _viewDraftPhoto(photo),
                                              child: ClipRRect(
                                                borderRadius:
                                                    BorderRadius.circular(8),
                                                child: Image.file(
                                                  File(
                                                    '${root.path}/${photo.relativePath}',
                                                  ),
                                                  width: 80,
                                                  height: 80,
                                                  fit: BoxFit.contain,
                                                  cacheWidth: 200,
                                                  errorBuilder: (_, _, _) =>
                                                      const SizedBox.square(
                                                        dimension: 80,
                                                        child: Icon(
                                                          Icons.image_outlined,
                                                        ),
                                                      ),
                                                ),
                                              ),
                                            ),
                                            IconButton(
                                              tooltip: t.delete,
                                              icon: const Icon(
                                                Icons.delete_outline,
                                                size: 20,
                                              ),
                                              onPressed: () =>
                                                  _deleteDraftPhoto(photo),
                                            ),
                                          ],
                                        ),
                                      ),
                                  ],
                                );
                              },
                            ),
                          FilledButton(
                            onPressed: () {
                              if (!_valid()) return;
                              _run(() async {
                                final index = issues.indexWhere(
                                  (i) => i['id'] == issue['id'],
                                );
                                if (index < 0) {
                                  issues.add(Map.of(issue));
                                } else {
                                  issues[index] = Map.of(issue);
                                }
                                editing = null;
                                await _persist();
                              });
                            },
                            child: const Text('Save issue'),
                          ),
                          if (issues.any((i) => i['id'] == issue['id']))
                            OutlinedButton(
                              style: kiviloDangerOutlinedStyle(context),
                              onPressed: () => _deleteIssue(issue),
                              child: const Text('Delete issue'),
                            ),
                          TextButton(
                            onPressed: () {
                              final isNewIssue = !issues.any(
                                (i) => i['id'] == issue['id'],
                              );
                              final draftPhotos = isNewIssue
                                  ? photos
                                        .where((p) => p.itemId == issue['id'])
                                        .toList()
                                  : const <PendingCapture>[];
                              if (draftPhotos.isEmpty) {
                                _change(() => editing = null);
                                return;
                              }
                              _run(() async {
                                for (final photo in draftPhotos) {
                                  await queue.requestDelete(photo.id);
                                }
                                editing = null;
                                photos = (await queue.forRoom(
                                  stage,
                                  owner!,
                                )).where((p) => !p.deleteRequested).toList();
                                await _persist();
                              });
                            },
                            child: const Text('Cancel'),
                          ),
                        ] else ...[
                          for (final i in issues)
                            ListTile(
                              contentPadding: EdgeInsets.zero,
                              title: Text(i['label']),
                              subtitle: Text(
                                [
                                  switch (i['change']) {
                                    'MISSING' => 'Missing item',
                                    'WEAR' => 'Wear',
                                    _ => 'Damage',
                                  },
                                  if ((i['note'] as String).isNotEmpty)
                                    i['note'],
                                ].join(', '),
                              ),
                              trailing: step == 'walk'
                                  ? Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        TextButton(
                                          onPressed: () => _change(
                                            () => editing = Map.of(i),
                                          ),
                                          child: const Text('Edit'),
                                        ),
                                        IconButton(
                                          tooltip: t.delete,
                                          icon: const Icon(
                                            Icons.delete_outline,
                                          ),
                                          onPressed: () => _deleteIssue(i),
                                        ),
                                      ],
                                    )
                                  : null,
                            ),
                          if (step == 'walk') ...[
                            const Text(
                              'Record damage or missing items as you walk. Costs can be entered later.',
                            ),
                            FilledButton(
                              onPressed: () => _change(
                                () => editing = {
                                  'id': newCaptureId(),
                                  'label': '',
                                  'note': '',
                                  'change': 'DAMAGE',
                                },
                              ),
                              child: const Text('Record an issue'),
                            ),
                            OutlinedButton(
                              onPressed: () => _change(() => step = 'details'),
                              child: Text(
                                issues.isEmpty
                                    ? 'Finish with no issues'
                                    : 'Review visit',
                              ),
                            ),
                            TextButton(
                              style: kiviloTertiaryStyle(context),
                              onPressed: _discardDraft,
                              child: const Text('Discard draft / Change address'),
                            ),
                            if (error == null && !busy)
                              const Text('Walkthrough saved on this device.'),
                          ] else ...[
                            if (issues.isEmpty)
                              const Text(
                                'No issues observed during this visit.',
                              ),
                            if (term.isEmpty) ...[
                              if (widget.initialAgreement case final agreement?
                                  when agreement.flags.isNotEmpty)
                                _MoveOutAgreementHeadsUpBanner(
                                  agreement: agreement,
                                ),
                              Text(
                                'Tenancy details for the report',
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                              for (final entry in {
                                if (widget.propertyId == null ||
                                    (details['postalCode'] ??
                                            widget.postalCode ??
                                            '')
                                        .isEmpty)
                                  'postalCode': widget.country == 'MY'
                                      ? 'Postcode'
                                      : 'Postal code',
                                'landlordName': 'Landlord name',
                                'tenantName': 'Tenant name',
                                'landlordEmail': 'Landlord email (optional)',
                                'tenantEmail': 'Tenant email (optional)',
                              }.entries)
                                _field(
                                  entry.key,
                                  entry.value,
                                  details[entry.key] ?? '',
                                  (v) => details[entry.key] = v,
                                  required: !entry.key.endsWith('Email'),
                                  keyboard: entry.key.endsWith('Email')
                                      ? TextInputType.emailAddress
                                      : entry.key == 'postalCode'
                                      ? TextInputType.number
                                      : TextInputType.name,
                                ),
                              if (widget.propertyId == null)
                                KiviloSelectField<String>(
                                  value:
                                      details['propertyType'] ??
                                      'PRIVATE_NON_LANDED',
                                  label: 'Property type',
                                options: [
                                  const KiviloSelectOption(
                                    value: 'PRIVATE_NON_LANDED',
                                    label: 'Private apartment',
                                  ),
                                  if (widget.country == 'SG')
                                    const KiviloSelectOption(
                                      value: 'HDB',
                                      label: 'HDB',
                                    ),
                                  const KiviloSelectOption(
                                    value: 'LANDED',
                                    label: 'Landed',
                                  ),
                                  const KiviloSelectOption(
                                    value: 'COMMERCIAL',
                                    label: 'Commercial',
                                  ),
                                ],
                                onChanged: (v) =>
                                    _change(() => details['propertyType'] = v),
                              ),
                              _date('startDate', 'Tenancy start'),
                              _date('endDate', 'Tenancy end'),
                              _field(
                                'deposit',
                                'Deposit (${widget.country == 'MY' ? 'MYR' : 'SGD'}, optional)',
                                details['deposit'] ?? '',
                                (v) => details['deposit'] = v,
                                required: false,
                                keyboard: const TextInputType.numberWithOptions(
                                  decimal: true,
                                ),
                              ),
                            ],
                            FilledButton(
                              onPressed: () {
                                if (!_valid()) return;
                                _run(_finish);
                              },
                              child: Text(
                                busy ? 'Saving…' : 'Create check-out report',
                              ),
                            ),
                            TextButton(
                              onPressed: () => _change(() => step = 'walk'),
                              child: const Text('Back to walkthrough'),
                            ),
                          ],
                        ],
                      ],
                      if (error != null)
                        KiviloNotice(
                          tone: KiviloTone.error,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Semantics(
                                liveRegion: true,
                                child: Text(
                                  error!,
                                  style: TextStyle(color: kivilo.red),
                                ),
                              ),
                              if (_upgradeableError && _billing != null) ...[
                                const SizedBox(height: 12),
                                FilledButton(
                                  onPressed: busy ? null : _openUpgrade,
                                  child: Text(t.upgradeToPro),
                                ),
                              ],
                            ],
                          ),
                        ),
                      if (busy) const LinearProgressIndicator(),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _MoveOutAgreementHeadsUpBanner extends StatelessWidget {
  const _MoveOutAgreementHeadsUpBanner({required this.agreement});

  final AgreementExtractResult agreement;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return KiviloNotice(
      tone: KiviloTone.warning,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(Icons.warning_amber_outlined, size: 18, color: kivilo.amber),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Heads up from agreement',
                  style: text.titleSmall?.copyWith(
                    color: kivilo.amber,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          for (var i = 0; i < agreement.flags.length; i++) ...[
            if (i > 0) const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 4,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(
                  agreement.flags[i].title,
                  style: text.titleSmall?.copyWith(
                    color: kivilo.ink,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                if (agreement.flags[i].clauseRef != null)
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 7,
                      vertical: 2,
                    ),
                    decoration: BoxDecoration(
                      color: kivilo.amber.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(99),
                    ),
                    child: Text(
                      agreement.flags[i].clauseRef!,
                      style: text.labelSmall?.copyWith(
                        color: kivilo.amber,
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                  ),
              ],
            ),
            if (agreement.flags[i].detail.isNotEmpty) ...[
              const SizedBox(height: 2),
              Text(
                agreement.flags[i].detail,
                style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
              ),
            ],
          ],
          const SizedBox(height: 10),
          Text(
            agreement.disclaimer,
            style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
          ),
        ],
      ),
    );
  }
}
