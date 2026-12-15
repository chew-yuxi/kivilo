import '../l10n/l10n.dart';
import 'dart:async';

import 'package:dio/dio.dart';
import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../models/supporting_documents.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/capture_backend.dart';
import '../services/capture_queue.dart';
import '../services/document_file.dart';
import '../services/external_url.dart';
import '../services/play_billing.dart';
import '../services/store_billing.dart';
import '../services/supporting_document_photos.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';
import '../ui/page_context_title.dart';
import '../ui/agreement_terms_view.dart';
import 'agreement_terms_screen.dart';
import 'billing_screen.dart';

class SupportingDocumentsScreen extends StatefulWidget {
  const SupportingDocumentsScreen({
    super.key,
    required this.tenancyId,
    this.initialRequestId,
    this.api,
    this.photos,
    this.openUrl,
    this.documentFile,
    this.pickFile,
    this.uploadBytesClient,
    this.billing,
  });

  final String tenancyId;
  final String? initialRequestId;
  final Api? api;
  final SupportingDocumentPhotos? photos;
  final Future<void> Function(Uri)? openUrl;
  final DocumentFile? documentFile;
  final Future<XFile?> Function()? pickFile;
  final Dio? uploadBytesClient;
  final StoreBilling? billing;

  @override
  State<SupportingDocumentsScreen> createState() =>
      _SupportingDocumentsScreenState();
}

class _SupportingDocumentsScreenState extends State<SupportingDocumentsScreen>
    with WidgetsBindingObserver {
  late final _api = widget.api ?? Api();
  late final String? _ownerId;
  late final _photos =
      widget.photos ??
      SupportingDocumentPhotos(api: _api, tenancyId: widget.tenancyId);
  SupportingDocuments? _data;
  Map<String, List<PendingCapture>> _pending = {};
  String? _error;
  bool _upgradeError = false;
  bool _loading = true;
  bool _busy = false;

  StoreBilling? get _billing =>
      widget.billing ?? AppleBilling.current ?? PlayBilling.current;

  Future<void> _openUpgrade() async {
    final billing = _billing;
    if (billing == null || !mounted) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => BillingScreen(api: _api, billing: billing),
      ),
    );
    if (mounted) {
      setState(() {
        _error = null;
        _upgradeError = false;
      });
      await _load();
    }
  }
  bool _showPreviousAgreements = false;
  bool _showPreviousPriorReports = false;
  bool _showOtherDocuments = false;
  bool _focusedInitialRequest = false;
  final _initialRequestKey = GlobalKey();
  StreamSubscription<EvidenceSyncUpdate>? _updates;

  @override
  void initState() {
    super.initState();
    // Capture the account before any picker, network request or browser round-trip.
    _ownerId = _api.currentOwnerId;
    _data = _api.retainedView<SupportingDocuments>(
      'documents:${widget.tenancyId}',
    );
    _loading = _data == null;
    _showOtherDocuments = widget.initialRequestId?.isNotEmpty == true;
    WidgetsBinding.instance.addObserver(this);
    _updates = evidenceSyncUpdates.listen((update) {
      if (!_busy &&
          update.stage == EvidenceSyncStage.complete &&
          _pending.values
              .expand((rows) => rows)
              .any((row) => row.clientId == update.clientId)) {
        unawaited(_load());
      }
    });
    unawaited(_load());
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && !_busy) unawaited(_load());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    unawaited(_updates?.cancel());
    super.dispose();
  }

  Future<void> _load() async {
    try {
      await _photos.recover();
      final data = await _api.supportingDocuments(
        widget.tenancyId,
        ownerId: _ownerId,
      );
      final pending = await _photos.pending([
        agreementQueueTarget,
        priorConditionReportQueueTarget,
        ?data.agreement.requestId,
        ?data.priorConditionReport.requestId,
        ...data.requests.map((request) => request.id),
      ]);
      if (_api.currentOwnerId != _ownerId) {
        throw const ApiFailure('Account changed. Open this page again.', 401);
      }
      if (mounted) {
        setState(() {
          _data = data;
          _pending = pending;
          _error = null;
          _upgradeError = false;
        });
        _api.retainView('documents:${widget.tenancyId}', data);
        if (!_focusedInitialRequest &&
            data.requests.any(
              (request) => request.id == widget.initialRequestId,
            )) {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            final target = _initialRequestKey.currentContext;
            if (mounted && target != null) {
              _focusedInitialRequest = true;
              unawaited(Scrollable.ensureVisible(target, alignment: 0.1));
            }
          });
        }
      }
    } catch (error) {
      if (mounted) {
        setState(() {
          _error = plainError(error);
          _upgradeError =
              isPlanLimitError(error) || isQuotaUpgradeError(error);
          if (error is ApiFailure &&
              (error.statusCode == 401 || error.statusCode == 404)) {
            _data = null;
            _pending = {};
            _api.forgetRetainedView('documents:${widget.tenancyId}');
          }
        });
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _run(
    Future<void> Function() operation, {
    bool refresh = false,
  }) async {
    setState(() {
      _busy = true;
      _error = null;
      _upgradeError = false;
    });
    try {
      await operation();
      if (refresh) await _load();
    } catch (error) {
      if (mounted) {
        setState(() {
          _error = plainError(error);
          _upgradeError =
              isPlanLimitError(error) || isQuotaUpgradeError(error);
          if (error is ApiFailure &&
              (error.statusCode == 401 || error.statusCode == 404)) {
            _data = null;
            _pending = {};
            _api.forgetRetainedView('documents:${widget.tenancyId}');
          }
        });
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _launch(Uri uri) async {
    if (_api.currentOwnerId != _ownerId) {
      throw const ApiFailure('Account changed. Open this page again.', 401);
    }
    if (widget.openUrl != null) return widget.openUrl!(uri);
    await openWebUrl(
      uri,
      failureMessage: 'Could not open this file. Try again.',
    );
  }

  Future<void> _request() async {
    final title = TextEditingController(text: t.paymentProof);
    final clientId = newCaptureId();
    bool saving = false;
    String? error;
    final result = await showKiviloDrawer<SupportingDocuments>(
      context: context,
      builder: (drawerContext) => StatefulBuilder(
        builder: (context, setDrawerState) => KiviloDrawer(
          title: Text(t.requestAnotherDocument),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(t.askTheTenantForAnOptionalSupporting),
              const SizedBox(height: 16),
              TextField(
                controller: title,
                enabled: !saving,
                maxLength: 120,
                decoration: InputDecoration(labelText: t.document),
              ),
              if (error != null)
                Text(error!, style: TextStyle(color: context.kivilo.red)),
            ],
          ),
          actions: [
            TextButton(
              onPressed: saving ? null : () => Navigator.pop(drawerContext),
              child: Text(t.cancel),
            ),
            FilledButton(
              onPressed: saving
                  ? null
                  : () async {
                      if (title.text.trim().isEmpty) {
                        setDrawerState(() => error = 'Enter a document name.');
                        return;
                      }
                      setDrawerState(() {
                        saving = true;
                        error = null;
                      });
                      try {
                        final data = await _api.requestSupportingDocument(
                          widget.tenancyId,
                          clientId: clientId,
                          title: title.text.trim(),
                          ownerId: _ownerId,
                        );
                        if (drawerContext.mounted) {
                          Navigator.pop(drawerContext, data);
                        }
                      } catch (failure) {
                        if (drawerContext.mounted) {
                          setDrawerState(() {
                            saving = false;
                            error = plainError(failure);
                          });
                        }
                      }
                    },
              child: Text(saving ? t.requesting : t.requestLabel),
            ),
          ],
        ),
      ),
    );
    // The drawer's route still animates out using this controller.
    await Future<void>.delayed(const Duration(milliseconds: 350));
    title.dispose();
    if (result != null && mounted) {
      _api.retainView('documents:${widget.tenancyId}', result);
      setState(() => _data = result);
      await _load();
    }
  }

  Future<void> _addPhoto(String requestId, ImageSource source) =>
      _run(() async {
        final uploaded = await _photos.add(requestId, source);
        if (uploaded == false && mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(t.photoSavedOnThisPhoneItWill)),
          );
        }
        final data = _data;
        if (data != null) {
          final pending = await _photos.pending([
            agreementQueueTarget,
            priorConditionReportQueueTarget,
            ?data.agreement.requestId,
            ?data.priorConditionReport.requestId,
            ...data.requests.map((request) => request.id),
          ]);
          if (mounted) setState(() => _pending = pending);
        }
      }, refresh: true);

  String _submittedAt(String iso) {
    final date = DateTime.parse(iso).toLocal();
    return '${shortDate(iso)} at ${date.hour.toString().padLeft(2, '0')}:${date.minute.toString().padLeft(2, '0')}';
  }

  Future<void> _reviewClause(SupportingDocuments data) async {
    final updated = await Navigator.of(context).push<SupportingDocuments>(
      MaterialPageRoute(
        builder: (_) => AgreementTermsScreen(
          tenancyId: widget.tenancyId,
          agreement: data.agreement,
          currency: data.currency,
          api: _api,
          ownerId: _ownerId,
          openUrl: widget.openUrl,
          documentFile: widget.documentFile,
        ),
      ),
    );
    if (updated != null && mounted) {
      setState(() => _data = updated);
      await _load();
    }
  }

  Future<void> _uploadPickedFile({
    required String label,
    required Future<String> Function() resolveRequestId,
  }) => _run(() async {
    final picked = await (widget.pickFile?.call() ??
        openFile(
          acceptedTypeGroups: [
            XTypeGroup(
              label: label,
              extensions: const ['pdf', 'jpg', 'jpeg', 'png', 'webp'],
              uniformTypeIdentifiers: const [
                'com.adobe.pdf',
                'public.jpeg',
                'public.png',
                'org.webmproject.webp',
              ],
            ),
          ],
        ));
    if (picked == null) return;
    if (_api.currentOwnerId != _ownerId) {
      throw const ApiFailure('Account changed. Open this page again.', 401);
    }
    final bytes = await picked.readAsBytes();
    final lower = picked.name.toLowerCase();
    final mimeType = lower.endsWith('.pdf')
        ? 'application/pdf'
        : lower.endsWith('.png')
        ? 'image/png'
        : lower.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';
    final requestId = await resolveRequestId();
    if (_api.currentOwnerId != _ownerId) {
      throw const ApiFailure('Account changed. Open this page again.', 401);
    }
    final metadata = {
      'clientId': newCaptureId(),
      'fileName': picked.name,
      'mimeType': mimeType,
      'byteSize': bytes.length,
    };
    final options = Options(extra: {'expectedOwnerId': ?_ownerId});
    final uploadRes = await _api.dio.post<Map<String, dynamic>>(
      '/api/v1/tenancies/${widget.tenancyId}/documents/$requestId/upload-url',
      data: metadata,
      options: options,
    );
    if (_api.currentOwnerId != _ownerId) {
      throw const ApiFailure('Account changed. Open this page again.', 401);
    }
    final permission = uploadRes.data!;
    if (permission['alreadyRegistered'] != true) {
      if (permission['alreadyUploaded'] != true) {
        final signedUrl = permission['signedUrl'] as String?;
        if (signedUrl == null) {
          throw const ApiFailure('Could not start upload. Try again.', null);
        }
        await (widget.uploadBytesClient ?? Dio()).put<void>(
          signedUrl,
          data: bytes,
          options: Options(headers: {'Content-Type': mimeType}),
        );
      }
      await _api.dio.post<Map<String, dynamic>>(
        '/api/v1/tenancies/${widget.tenancyId}/documents/$requestId/files',
        data: metadata,
        options: options,
      );
    }
    final updated = await _api.supportingDocuments(
      widget.tenancyId,
      ownerId: _ownerId,
    );
    if (mounted) {
      _api.retainView('documents:${widget.tenancyId}', updated);
      setState(() => _data = updated);
    }
  }, refresh: true);

  Future<void> _uploadAgreementFile(SupportingDocuments data) =>
      _uploadPickedFile(
        label: t.tenancyAgreement,
        resolveRequestId: () async {
          if (data.agreement.requestId case final existing?) return existing;
          final response = await _api.dio.post<Map<String, dynamic>>(
            '/api/v1/tenancies/${widget.tenancyId}/documents/agreement',
            data: const <String, dynamic>{},
            options: Options(extra: {'expectedOwnerId': ?_ownerId}),
          );
          final prepared = SupportingDocuments.fromJson(response.data!);
          final requestId = prepared.agreement.requestId;
          if (requestId == null) {
            throw const ApiFailure(
              'Could not prepare tenancy agreement upload.',
              null,
            );
          }
          return requestId;
        },
      );

  Future<void> _uploadRequestFile(String requestId) => _uploadPickedFile(
    label: t.document,
    resolveRequestId: () async => requestId,
  );

  Future<void> _uploadPriorReportFile() => _run(() async {
    final picked = await openFile(
      acceptedTypeGroups: const [
        XTypeGroup(
          label: 'Condition report',
          extensions: ['pdf', 'jpg', 'jpeg', 'png', 'webp'],
          uniformTypeIdentifiers: [
            'com.adobe.pdf',
            'public.jpeg',
            'public.png',
            'org.webmproject.webp',
          ],
        ),
      ],
    );
    if (picked == null) return;
    final bytes = await picked.readAsBytes();
    final lower = picked.name.toLowerCase();
    final mimeType = lower.endsWith('.pdf')
        ? 'application/pdf'
        : lower.endsWith('.png')
        ? 'image/png'
        : lower.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';
    final updated = await _api.uploadPriorConditionReportBytes(
      widget.tenancyId,
      clientId: newCaptureId(),
      fileName: picked.name,
      mimeType: mimeType,
      bytes: bytes,
      ownerId: _ownerId,
    );
    if (mounted) {
      _api.retainView('documents:${widget.tenancyId}', updated);
      setState(() => _data = updated);
    }
  }, refresh: true);

  Future<void> _openBrowser({
    bool agreement = false,
    bool priorReport = false,
    String? requestId,
  }) => _run(
    () => _launch(
      Uri.parse(_api.dio.options.baseUrl)
          .resolve(
            '/tenancies/${widget.tenancyId}/documents${agreement ? '#tenancy-agreement' : priorReport ? '#prior-condition-report' : ''}',
          )
          .replace(
            queryParameters: requestId == null
                ? null
                : {'requestId': requestId},
          ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final otherPending =
        _data?.requests.fold<int>(
          0,
          (count, request) => count + (_pending[request.id]?.length ?? 0),
        ) ??
        0;
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Scaffold(
      backgroundColor: kivilo.canvas,
      appBar: AppBar(
        title: PageContextTitle(
          title: t.documents,
          contextLabel: _data?.propertyLabel ?? '',
        ),
      ),
      body: KiviloContent(
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  SizedBox(
                    height: 4,
                    child: _busy ? const LinearProgressIndicator() : null,
                  ),
                  Expanded(
                    child: RefreshIndicator(
                      onRefresh: _load,
                      child: _data == null && _error != null
                          ? KiviloMessage(
                              icon: Icons.error_outline,
                              title: t.couldNotLoadDocuments,
                              body: _error!,
                              actionLabel: 'Try again',
                              onAction: _busy ? null : _load,
                            )
                          : SingleChildScrollView(
                              physics: const AlwaysScrollableScrollPhysics(),
                              padding: kiviloScreenPadding,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  if (_error != null) ...[
                                    KiviloNotice(
                                      tone: KiviloTone.error,
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.stretch,
                                        children: [
                                          Text(_error!),
                                          if (_upgradeError &&
                                              _billing != null) ...[
                                            const SizedBox(height: 12),
                                            FilledButton(
                                              onPressed: _busy
                                                  ? null
                                                  : _openUpgrade,
                                              child: Text(t.upgradeToPro),
                                            ),
                                          ],
                                        ],
                                      ),
                                    ),
                                    const SizedBox(height: 8),
                                    OutlinedButton(
                                      onPressed: _busy ? null : _load,
                                      child: Text(t.tryAgain),
                                    ),
                                    const SizedBox(height: 12),
                                  ],
                                  if (_data case final data?) ...[
                                    Text(
                                      '${data.tenantName}, ${shortDate(data.startDate)} to ${shortDate(data.endDate)}',
                                      style: text.bodyMedium?.copyWith(
                                        color: kivilo.inkSecondary,
                                        fontFeatures: const [
                                          FontFeature.tabularFigures(),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(height: kiviloHeadingGap),
                                    _agreementCard(data),
                                    const SizedBox(height: 16),
                                    _priorConditionReportCard(data),
                                    const SizedBox(height: 20),
                                    Align(
                                      alignment: Alignment.centerLeft,
                                      child: TextButton(
                                        style: kiviloTertiaryStyle(context)
                                            .copyWith(
                                              minimumSize:
                                                  const WidgetStatePropertyAll(
                                                    Size(0, 44),
                                                  ),
                                              padding:
                                                  const WidgetStatePropertyAll(
                                                    EdgeInsets.symmetric(
                                                      horizontal: 4,
                                                      vertical: 8,
                                                    ),
                                                  ),
                                            ),
                                        onPressed: () => setState(
                                          () => _showOtherDocuments =
                                              !_showOtherDocuments,
                                        ),
                                        child: Text(
                                          '${_showOtherDocuments ? t.hideOtherDocuments : t.otherDocuments} (${data.requests.length})',
                                          style: const TextStyle(
                                            fontFeatures: [
                                              FontFeature.tabularFigures(),
                                            ],
                                          ),
                                        ),
                                      ),
                                    ),
                                    if (!_showOtherDocuments &&
                                        otherPending > 0) ...[
                                      const SizedBox(height: 4),
                                      Text(
                                        '$otherPending ${otherPending == 1 ? t.photoWord : t.photosLabel} saved on this phone, waiting to upload.',
                                        style: text.bodySmall?.copyWith(
                                          color: kivilo.inkSecondary,
                                          fontFeatures: const [
                                            FontFeature.tabularFigures(),
                                          ],
                                        ),
                                      ),
                                    ],
                                    if (_showOtherDocuments) ...[
                                      const SizedBox(height: 6),
                                      Text(
                                        t.optionalSupportingFilesForThisTenancy,
                                        style: text.bodyMedium?.copyWith(
                                          color: kivilo.inkSecondary,
                                        ),
                                      ),
                                      const SizedBox(height: 12),
                                      if (data.canRequest) ...[
                                        OutlinedButton(
                                          onPressed: _busy ? null : _request,
                                          child: Text(t.requestAnotherDocument),
                                        ),
                                        const SizedBox(height: 12),
                                      ],
                                      for (final request in data.requests)
                                        _requestCard(request),
                                      if (data.requests.isEmpty)
                                        Card(
                                          color: kivilo.surface,
                                          child: Padding(
                                            padding: const EdgeInsets.all(16),
                                            child: Text(
                                              t.noOtherDocumentsRequested,
                                              style: text.bodyMedium?.copyWith(
                                                color: kivilo.inkSecondary,
                                              ),
                                            ),
                                          ),
                                        ),
                                    ],
                                    const SizedBox(height: 20),
                                    Text(
                                      t.privateToTheTenantLandlordAndAgents,
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: kivilo.inkSubtle,
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                    ),
                  ),
                ],
              ),
      ),
    );
  }

  Widget _agreementCard(SupportingDocuments data) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final agreement = data.agreement;
    final current = agreement.files
        .where((file) => file.id == agreement.currentFileId)
        .toList();
    final previous = agreement.files
        .where((file) => file.id != agreement.currentFileId)
        .toList();
    final pending = [
      ...?_pending[agreementQueueTarget],
      if (agreement.requestId != null) ...?_pending[agreement.requestId],
    ];
    return Card(
      color: kivilo.surface,
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              t.tenancyAgreement,
              style: text.headlineSmall,
            ),
            const SizedBox(height: 6),
            Text(
              agreement.files.isEmpty
                  ? t.keepTheSignedAgreementWithThisProperty
                  : agreement.canReview
                  ? t.yourAgreementAndReviewedRepairTerms
                  : t.yourAgreementForThisTenancy,
              style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
            ),
            if (agreement.requestId case final requestId?) ...[
              if (current.isNotEmpty) ...[
                const SizedBox(height: 16),
                Text(
                  t.currentAgreement,
                  style: text.labelLarge?.copyWith(color: kivilo.inkSecondary),
                ),
                const SizedBox(height: 8),
                _fileListBox(requestId, current),
              ],
              if (previous.isNotEmpty) ...[
                const SizedBox(height: 4),
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton(
                    style: kiviloTertiaryStyle(context).copyWith(
                      minimumSize: const WidgetStatePropertyAll(Size(0, 44)),
                      padding: const WidgetStatePropertyAll(
                        EdgeInsets.symmetric(horizontal: 4, vertical: 8),
                      ),
                    ),
                    onPressed: () => setState(
                      () => _showPreviousAgreements = !_showPreviousAgreements,
                    ),
                    child: Text(
                      '${_showPreviousAgreements ? t.hidePreviousAgreements : t.previousAgreements} (${previous.length})',
                      style: const TextStyle(
                        fontFeatures: [FontFeature.tabularFigures()],
                      ),
                    ),
                  ),
                ),
                if (_showPreviousAgreements) ...[
                  const SizedBox(height: 4),
                  _fileListBox(requestId, previous),
                ],
              ],
            ],
            ..._pendingPhotos(pending),
            if (agreement.canUpload) ...[
              const SizedBox(height: 14),
              FilledButton.icon(
                onPressed: _busy ? null : () => _uploadAgreementFile(data),
                icon: const Icon(Icons.description_outlined),
                label: Text(t.uploadAgreementFile),
              ),
              const SizedBox(height: kiviloButtonGap),
              _photoButtons(agreementQueueTarget),
              const SizedBox(height: 4),
              TextButton(
                style: kiviloTertiaryStyle(context).copyWith(
                  minimumSize: const WidgetStatePropertyAll(Size(0, 44)),
                ),
                onPressed: _busy ? null : () => _openBrowser(agreement: true),
                child: Text(t.uploadPdfInBrowser),
              ),
            ],
            if (agreement.terms case final terms?) ...[
              Divider(height: 28, color: kivilo.hairline),
              AgreementTermsView(
                terms: terms,
                currency: data.currency,
                matchesCurrentAgreement: agreement.termsMatchCurrentFile,
              ),
            ] else if (data.currentMinorRepairCap case final cap?) ...[
              Divider(height: 24, color: kivilo.hairline),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 10,
                ),
                decoration: BoxDecoration(
                  color: kivilo.surfaceRaised,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  'Current minor repair cap: ${currencySymbol(data.currency)}$cap per repair',
                  style: text.bodyMedium?.copyWith(
                    color: kivilo.ink,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
              ),
            ],
            if (agreement.canReview && agreement.currentFileId != null) ...[
              const SizedBox(height: 12),
              OutlinedButton(
                onPressed: _busy ? null : () => _reviewClause(data),
                child: Text(t.reviewMaintenanceClause),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _priorConditionReportCard(SupportingDocuments data) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final slot = data.priorConditionReport;
    final current = slot.files
        .where((file) => file.id == slot.currentFileId)
        .toList();
    final previous = slot.files
        .where((file) => file.id != slot.currentFileId)
        .toList();
    final pending = [
      ...?_pending[priorConditionReportQueueTarget],
      if (slot.requestId != null) ...?_pending[slot.requestId],
    ];
    return Card(
      color: kivilo.surface,
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              t.priorConditionReportTitle,
              style: text.headlineSmall,
            ),
            const SizedBox(height: 6),
            Text(
              t.priorConditionReportBody,
              style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
            ),
            if (slot.requestId case final requestId?) ...[
              if (current.isNotEmpty) ...[
                const SizedBox(height: 16),
                Text(
                  t.priorConditionReportCurrent,
                  style: text.labelLarge?.copyWith(color: kivilo.inkSecondary),
                ),
                const SizedBox(height: 8),
                _fileListBox(requestId, current),
              ],
              if (previous.isNotEmpty) ...[
                const SizedBox(height: 4),
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton(
                    style: kiviloTertiaryStyle(context).copyWith(
                      minimumSize: const WidgetStatePropertyAll(Size(0, 44)),
                      padding: const WidgetStatePropertyAll(
                        EdgeInsets.symmetric(horizontal: 4, vertical: 8),
                      ),
                    ),
                    onPressed: () => setState(
                      () => _showPreviousPriorReports =
                          !_showPreviousPriorReports,
                    ),
                    child: Text(
                      '${_showPreviousPriorReports ? t.hidePreviousConditionReports : t.priorConditionReportPrevious} (${previous.length})',
                      style: const TextStyle(
                        fontFeatures: [FontFeature.tabularFigures()],
                      ),
                    ),
                  ),
                ),
                if (_showPreviousPriorReports) ...[
                  const SizedBox(height: 4),
                  _fileListBox(requestId, previous),
                ],
              ],
            ],
            ..._pendingPhotos(pending),
            if (slot.canUpload) ...[
              const SizedBox(height: 14),
              OutlinedButton.icon(
                onPressed: _busy ? null : _uploadPriorReportFile,
                icon: const Icon(Icons.description_outlined),
                label: Text(t.uploadPdfOrImage),
              ),
              const SizedBox(height: kiviloButtonGap),
              _photoButtons(priorConditionReportQueueTarget),
            ],
          ],
        ),
      ),
    );
  }

  Future<void> _openDocument(
    String requestId,
    SupportingDocumentFile file,
  ) => _run(() async {
    final url = await _api.supportingDocumentUrl(
      widget.tenancyId,
      requestId,
      file.id,
      ownerId: _ownerId,
    );
    if (_api.currentOwnerId != _ownerId) {
      throw const ApiFailure('Account changed. Open this page again.', 401);
    }
    if (!mounted) return;
    await (widget.documentFile ?? DocumentFile()).open(
      context,
      url: url,
      fileName: file.fileName,
      mimeType: file.mimeType,
    );
  });

  Widget _fileListBox(String requestId, List<SupportingDocumentFile> files) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Material(
      color: kivilo.surfaceRaised,
      borderRadius: BorderRadius.circular(14),
      clipBehavior: Clip.antiAlias,
      child: Column(
        children: [
          for (var i = 0; i < files.length; i++) ...[
            if (i > 0)
              Divider(
                height: 1,
                indent: 52,
                endIndent: 14,
                color: kivilo.hairline,
              ),
            ListTile(
              contentPadding: const EdgeInsets.symmetric(
                horizontal: 12,
                vertical: 2,
              ),
              leading: Container(
                width: 34,
                height: 34,
                decoration: BoxDecoration(
                  color: kivilo.roseBlush,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(
                  Icons.description_outlined,
                  size: 18,
                  color: kivilo.accent,
                ),
              ),
              title: Text(
                files[i].fileName,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: text.titleSmall?.copyWith(color: kivilo.ink),
              ),
              subtitle: Text(
                '${files[i].submittedBy}, ${_submittedAt(files[i].submittedAt)}',
                style: text.bodySmall?.copyWith(
                  color: kivilo.inkSecondary,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
              trailing: Icon(
                Icons.chevron_right,
                color: kivilo.inkSubtle,
                size: 20,
              ),
              onTap: _busy ? null : () => _openDocument(requestId, files[i]),
            ),
          ],
        ],
      ),
    );
  }

  List<Widget> _pendingPhotos(List<PendingCapture> pending) => [
    if (pending.isNotEmpty) ...[
      const SizedBox(height: 12),
      Text(
        '${pending.length} ${pending.length == 1 ? t.photoWord : t.photosLabel} saved on this phone, waiting to upload.',
        style: Theme.of(context).textTheme.bodySmall?.copyWith(
          color: context.kivilo.inkSecondary,
          fontFeatures: const [FontFeature.tabularFigures()],
        ),
      ),
      for (final error
          in pending.map((row) => row.lastError).whereType<String>().toSet())
        Text(
          error,
          style: Theme.of(
            context,
          ).textTheme.bodySmall?.copyWith(color: context.kivilo.red),
        ),
      const SizedBox(height: kiviloButtonGap),
      OutlinedButton(
        onPressed: _busy ? null : () => _run(_photos.retry, refresh: true),
        child: Text(t.retryUpload),
      ),
    ],
  ];

  Widget _photoButtons(String requestId) => KiviloButtonRow(
    stackBelowWidth: 280,
    children: [
      OutlinedButton(
        onPressed: _busy ? null : () => _addPhoto(requestId, ImageSource.camera),
        child: Text(
          t.takePhotoShort,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
      ),
      OutlinedButton(
        onPressed: _busy
            ? null
            : () => _addPhoto(requestId, ImageSource.gallery),
        child: Text(
          t.choosePhoto,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
      ),
    ],
  );

  Widget _requestCard(SupportingDocumentRequest request) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Card(
      key: request.id == widget.initialRequestId ? _initialRequestKey : null,
      color: kivilo.surface,
      margin: const EdgeInsets.only(bottom: 16),
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(request.title, style: text.titleLarge),
            const SizedBox(height: 4),
            Text(
              'Requested by ${request.requestedBy}, ${shortDate(request.requestedAt)}',
              style: text.bodySmall?.copyWith(
                color: kivilo.inkSecondary,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
            const SizedBox(height: 12),
            if (request.files.isEmpty)
              Text(
                request.canUpload
                    ? t.uploadTheRequestedDocumentBelow
                    : t.waitingForTheTenantToUpload,
                style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
              )
            else
              _fileListBox(request.id, request.files),
            ..._pendingPhotos(_pending[request.id] ?? const []),
            if (request.canUpload) ...[
              const SizedBox(height: kiviloButtonGap),
              OutlinedButton.icon(
                onPressed: _busy ? null : () => _uploadRequestFile(request.id),
                icon: const Icon(Icons.description_outlined),
                label: Text(t.uploadDocumentFile),
              ),
              const SizedBox(height: kiviloButtonGap),
              _photoButtons(request.id),
              const SizedBox(height: 4),
              TextButton(
                style: kiviloTertiaryStyle(context).copyWith(
                  minimumSize: const WidgetStatePropertyAll(Size(0, 44)),
                ),
                onPressed: _busy
                    ? null
                    : () => _openBrowser(requestId: request.id),
                child: Text(t.uploadPdfInBrowser),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
