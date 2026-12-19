import 'dart:async';

import 'package:dio/dio.dart';
import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';

import '../l10n/l10n.dart';
import '../models/agency.dart';
import '../models/agreement_extract.dart';
import '../models/property_work.dart';
import '../services/api.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';
import 'contact_picker_screen.dart';

enum _PropertyStep { team, goal, agreement, address, details }

enum NewPropertyGoal {
  marketing,
  renewal,
  ongoingTenancy,
  checkIn,
  checkOut,
  propertyOnly,
}

class NewPropertyResult {
  const NewPropertyResult({
    required this.propertyId,
    required this.address,
    required this.propertyType,
    required this.country,
    required this.goal,
    this.postalCode,
    this.bedrooms,
    this.bathrooms,
    this.agencyId,
    this.agencyName,
    this.landlordName,
    this.landlordEmail,
    this.extractedAgreement,
    this.agreementFiles,
  });

  final String propertyId;
  String get id => propertyId;
  final String address;
  final String propertyType;
  final String country;
  final String? postalCode;
  final int? bedrooms;
  final int? bathrooms;
  final String? agencyId;
  final String? agencyName;
  final String? landlordName;
  final String? landlordEmail;
  final NewPropertyGoal goal;
  final AgreementExtractResult? extractedAgreement;
  final List<XFile>? agreementFiles;

  bool get openStudio => goal == NewPropertyGoal.marketing;

  StartableProperty toStartableProperty() => StartableProperty(
    id: propertyId,
    address: address,
    propertyType: propertyType,
    country: country,
    lastTenant: '',
    lastEndDate: '',
    agencyId: agencyId,
    agencyName: agencyName,
    lastLandlordName: landlordName,
    lastLandlordEmail: landlordEmail,
  );
}

class NewPropertyScreen extends StatefulWidget {
  const NewPropertyScreen({
    super.key,
    this.api,
    this.initialAgency,
    this.agencies = const [],
    this.country = 'SG',
    this.initialGoal = NewPropertyGoal.marketing,
    this.initialAgreementFiles,
    this.skipToAgreement = false,
    this.pickAgreementPdf,
    this.pickAgreementPhotos,
  });

  final Api? api;
  final AgencySummary? initialAgency;
  final List<AgencySummary> agencies;
  final String country;
  final NewPropertyGoal initialGoal;
  final List<XFile>? initialAgreementFiles;
  final bool skipToAgreement;
  final Future<XFile?> Function()? pickAgreementPdf;
  final Future<List<XFile>> Function()? pickAgreementPhotos;

  @override
  State<NewPropertyScreen> createState() => _NewPropertyScreenState();
}

class _NewPropertyScreenState extends State<NewPropertyScreen> {
  late final _api = widget.api ?? Api();
  final _formKey = GlobalKey<FormState>();

  bool get _hasAgreementStep =>
      _goal == NewPropertyGoal.checkIn ||
      _goal == NewPropertyGoal.checkOut ||
      _goal == NewPropertyGoal.renewal ||
      _goal == NewPropertyGoal.ongoingTenancy;

  bool get _skipsDetailsStep => _goal == NewPropertyGoal.marketing;

  List<_PropertyStep> get _steps => [
    if (widget.agencies.isNotEmpty) _PropertyStep.team,
    _PropertyStep.goal,
    if (_hasAgreementStep) _PropertyStep.agreement,
    _PropertyStep.address,
    if (!_skipsDetailsStep) _PropertyStep.details,
  ];

  late NewPropertyGoal _goal = widget.initialGoal;
  late String _country = widget.country;
  late _PropertyStep _step =
      widget.skipToAgreement && _hasAgreementStep
      ? _PropertyStep.agreement
      : _steps.first;

  final _search = TextEditingController();
  final _line1 = TextEditingController();
  final _unit = TextEditingController();
  final _postal = TextEditingController();
  final _bedrooms = TextEditingController();
  final _bathrooms = TextEditingController();
  final _areaSqft = TextEditingController();
  final _landlordName = TextEditingController();
  final _landlordEmail = TextEditingController();

  late String? _agencyId = widget.agencies.isEmpty
      ? null
      : widget.initialAgency?.id;
  String _propertyType = 'PRIVATE_NON_LANDED';
  bool _typeSuggested = false;
  bool _showMarketingOptionalDetails = false;
  List<AddressMatch> _matches = const [];
  bool _searching = false;
  bool _saving = false;
  bool _extracting = false;
  CancelToken? _extractCancelToken;
  AgreementExtractResult? _extractResult;
  List<XFile>? _agreementFiles;
  String? _error;
  Timer? _debounce;

  static const _maxAgreementUploadBytes = 4 * 1024 * 1024;

  @override
  void initState() {
    super.initState();
    final shared = widget.initialAgreementFiles;
    if (shared != null && shared.isNotEmpty && _hasAgreementStep) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        unawaited(_runAgreementExtraction(shared));
      });
    }
  }

  @override
  void dispose() {
    _extractCancelToken?.cancel('Disposed');
    _extractCancelToken = null;
    _debounce?.cancel();
    _search.dispose();
    _line1.dispose();
    _unit.dispose();
    _postal.dispose();
    _bedrooms.dispose();
    _bathrooms.dispose();
    _areaSqft.dispose();
    _landlordName.dispose();
    _landlordEmail.dispose();
    super.dispose();
  }

  void _onSearchChanged(String raw) {
    _debounce?.cancel();
    final query = raw.trim();
    if (query.length < 3) {
      setState(() {
        _matches = const [];
        _searching = false;
      });
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 280), () async {
      if (!mounted) return;
      setState(() => _searching = true);
      try {
        final results = await _api.searchAddresses(
          query,
          country: _country,
        );
        if (mounted && _search.text.trim() == query) {
          setState(() => _matches = results);
        }
      } catch (_) {
        if (mounted && _search.text.trim() == query) {
          setState(() => _matches = const []);
        }
      } finally {
        if (mounted && _search.text.trim() == query) {
          setState(() => _searching = false);
        }
      }
    });
  }

  void _selectAddress(AddressMatch match) {
    setState(() {
      _line1.text = match.line1;
      _postal.text = match.postalCode;
      _search.clear();
      _searching = false;
      _matches = const [];
      if (match.suggestedPropertyType != null) {
        final allowed = _country == 'SG'
            ? const {'HDB', 'PRIVATE_NON_LANDED', 'LANDED', 'COMMERCIAL'}
            : const {'PRIVATE_NON_LANDED', 'LANDED', 'COMMERCIAL'};
        if (allowed.contains(match.suggestedPropertyType)) {
          _propertyType = match.suggestedPropertyType!;
          _typeSuggested = true;
        }
      }
      if (match.suggestedBedrooms != null && _bedrooms.text.isEmpty) {
        _bedrooms.text = match.suggestedBedrooms.toString();
      }
      if (match.suggestedBathrooms != null && _bathrooms.text.isEmpty) {
        _bathrooms.text = match.suggestedBathrooms.toString();
      }
    });
  }

  Future<void> _pickAndExtractPdf() async {
    if (_extracting || _saving) return;
    setState(() => _error = null);
    try {
      final picked =
          await (widget.pickAgreementPdf?.call() ??
              openFile(
                acceptedTypeGroups: const [
                  XTypeGroup(
                    label: 'Tenancy agreement PDF',
                    extensions: ['pdf'],
                    uniformTypeIdentifiers: ['com.adobe.pdf'],
                  ),
                ],
              ));
      if (picked == null || !mounted) return;
      await _runAgreementExtraction([picked]);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    }
  }

  Future<void> _showCloudDriveHelp(BuildContext context) async {
    final isIos = Theme.of(context).platform == TargetPlatform.iOS;
    final steps = isIos
        ? const [
            ('1', 'Tap Open Files now below', 'Opens your iPhone Files picker.'),
            (
              '2',
              'Tap Browse at the top left',
              'Shows iCloud, OneDrive, Google Drive and Dropbox.',
            ),
            (
              '3',
              'Still missing your drive?',
              'Tap ... at the top right, tap Edit, and switch OneDrive or Google Drive on. You only do this once.',
            ),
          ]
        : const [
            ('1', 'Tap Open Files now below', 'Opens your phone file picker.'),
            (
              '2',
              'Tap the menu at the top left',
              'Choose OneDrive, Google Drive or Dropbox from the sidebar.',
            ),
            (
              '3',
              'Pick your agreement PDF',
              'Make sure the OneDrive or Google Drive app is signed in on this phone.',
            ),
          ];

    final openNow = await showKiviloDrawer<bool>(
      context: context,
      builder: (drawerContext) {
        final kivilo = drawerContext.kivilo;
        final text = Theme.of(drawerContext).textTheme;
        final isDark = Theme.of(drawerContext).brightness == Brightness.dark;
        return KiviloDrawer(
          title: const Text('Upload from OneDrive or Google Drive'),
          content: Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: isDark ? kivilo.surfaceRaised : kivilo.surface,
              borderRadius: BorderRadius.circular(16),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (var i = 0; i < steps.length; i++) ...[
                  if (i > 0) ...[
                    const SizedBox(height: 12),
                    Divider(height: 1, color: kivilo.hairline),
                    const SizedBox(height: 12),
                  ],
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Container(
                        width: 24,
                        height: 24,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: kivilo.roseBlush,
                          shape: BoxShape.circle,
                        ),
                        child: Text(
                          steps[i].$1,
                          style: text.labelMedium?.copyWith(
                            color: kivilo.accent,
                            fontWeight: FontWeight.w700,
                            fontFeatures: const [FontFeature.tabularFigures()],
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              steps[i].$2,
                              style: text.titleSmall?.copyWith(
                                color: kivilo.ink,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              steps[i].$3,
                              style: text.bodySmall?.copyWith(
                                color: kivilo.inkSecondary,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ],
                const SizedBox(height: 12),
                Divider(height: 1, color: kivilo.hairline),
                const SizedBox(height: 10),
                Text(
                  'Tip: You can also open any PDF in OneDrive, WhatsApp, Mail or Google Drive and tap Share, then Kivilo.',
                  style: text.bodySmall?.copyWith(
                    color: kivilo.inkSecondary,
                  ),
                ),
              ],
            ),
          ),
          actions: [
            FilledButton.icon(
              onPressed: () => Navigator.of(drawerContext).pop(true),
              icon: const Icon(Icons.description_outlined, size: 18),
              label: const Text('Open Files now'),
            ),
          ],
        );
      },
    );
    if (openNow == true && mounted) {
      await _pickAndExtractPdf();
    }
  }

  Future<void> _pickAndExtractPhotos() async {
    if (_extracting || _saving) return;
    setState(() => _error = null);
    try {
      final picked =
          await (widget.pickAgreementPhotos?.call() ??
              ImagePicker().pickMultiImage(
                limit: 6,
                maxWidth: 1600,
                maxHeight: 1600,
                imageQuality: 78,
              ));
      if (picked.isEmpty || !mounted) return;
      final capped = picked.length > 6 ? picked.sublist(0, 6) : picked;
      await _runAgreementExtraction(capped);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    }
  }

  Future<void> _runAgreementExtraction(List<XFile> files) async {
    var totalBytes = 0;
    for (final file in files) {
      totalBytes += await file.length();
      if (!mounted) return;
    }
    if (totalBytes > _maxAgreementUploadBytes) {
      setState(
        () => _error =
            'Keep the uploaded agreement under 4 MB total (try a smaller PDF or fewer pages).',
      );
      return;
    }

    _extractCancelToken?.cancel('Replaced by a new upload');
    final cancelToken = CancelToken();
    _extractCancelToken = cancelToken;

    setState(() {
      _extracting = true;
      _error = null;
    });
    try {
      final result = await _api.extractTenancyAgreement(
        files: files,
        country: _country,
        cancelToken: cancelToken,
      );
      if (!mounted || cancelToken.isCancelled) return;
      setState(() {
        _extractResult = result;
        _agreementFiles = files;
        _applyExtractedAgreement(result);
      });
    } catch (error) {
      if (!mounted || cancelToken.isCancelled) return;
      setState(() => _error = plainError(error));
    } finally {
      if (identical(_extractCancelToken, cancelToken)) {
        _extractCancelToken = null;
      }
      if (mounted && !cancelToken.isCancelled) {
        setState(() => _extracting = false);
      }
    }
  }

  void _cancelExtractionAndEnterManually() {
    _extractCancelToken?.cancel('Cancelled by user');
    _extractCancelToken = null;
    setState(() {
      _extracting = false;
      _error = null;
    });
    _moveTo(_PropertyStep.address);
  }

  void _clearExtractedFields() {
    _country = widget.country;
    _line1.clear();
    _unit.clear();
    _postal.clear();
    _landlordName.clear();
    _landlordEmail.clear();
    _propertyType = 'PRIVATE_NON_LANDED';
    _typeSuggested = false;
    _extractResult = null;
    _agreementFiles = null;
  }

  void _selectGoal(NewPropertyGoal next) {
    setState(() {
      final nextHasAgreement =
          next == NewPropertyGoal.checkIn ||
          next == NewPropertyGoal.checkOut ||
          next == NewPropertyGoal.renewal ||
          next == NewPropertyGoal.ongoingTenancy;
      if (!nextHasAgreement &&
          (_extractResult != null || _agreementFiles != null)) {
        _clearExtractedFields();
      }
      _goal = next;
    });
  }

  String _normalizeExtractedPostal(String raw) {
    final trimmed = raw.trim();
    final digits = trimmed.replaceAll(RegExp(r'[^0-9]'), '');
    final expectedLength = _country == 'MY' ? 5 : 6;
    if (digits.length == expectedLength) return digits;
    final match = RegExp('(?<!\\d)\\d{$expectedLength}(?!\\d)').firstMatch(trimmed);
    if (match != null) return match.group(0)!;
    return trimmed;
  }

  String _truncateField(String raw, int maxLength) {
    final trimmed = raw.trim();
    return trimmed.length <= maxLength
        ? trimmed
        : trimmed.substring(0, maxLength);
  }

  void _switchCountry(String nextCountry) {
    if (nextCountry != 'SG' && nextCountry != 'MY') return;
    if (nextCountry == _country) return;
    setState(() {
      _country = nextCountry;
      _matches = const [];
      if (_country == 'MY' && _propertyType == 'HDB') {
        _propertyType = 'PRIVATE_NON_LANDED';
        _typeSuggested = false;
      }
      final rawPostal = _extractResult?.extracted.postalCode;
      if (rawPostal != null && rawPostal.trim().isNotEmpty) {
        _postal.text = _normalizeExtractedPostal(rawPostal);
      }
    });
  }

  void _applyExtractedAgreement(AgreementExtractResult result) {
    final data = result.extracted;
    if (data.addressLine1 != null && data.addressLine1!.trim().isNotEmpty) {
      _line1.text = _truncateField(data.addressLine1!, 160);
    }
    if (data.unit != null && data.unit!.trim().isNotEmpty) {
      _unit.text = _truncateField(data.unit!, 32);
    }
    if (data.postalCode != null && data.postalCode!.trim().isNotEmpty) {
      _postal.text = _normalizeExtractedPostal(data.postalCode!);
    }
    if (data.propertyType != null) {
      final allowed = _country == 'SG'
          ? const {'HDB', 'PRIVATE_NON_LANDED', 'LANDED', 'COMMERCIAL'}
          : const {'PRIVATE_NON_LANDED', 'LANDED', 'COMMERCIAL'};
      if (allowed.contains(data.propertyType)) {
        _propertyType = data.propertyType!;
        _typeSuggested = false;
      }
    }
    if (data.landlordName != null && data.landlordName!.trim().isNotEmpty) {
      _landlordName.text = data.landlordName!.trim();
    }
    if (data.landlordEmail != null && data.landlordEmail!.trim().isNotEmpty) {
      _landlordEmail.text = data.landlordEmail!.trim();
    }
  }

  Future<void> _submit() async {
    final line1 = _line1.text.trim();
    final postal = _postal.text.trim();
    if (_saving) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final landlordName = _landlordName.text.trim();
      final landlordEmail = _landlordEmail.text.trim().toLowerCase();
      final result = await _api.createProperty(
        line1: line1,
        unit: _unit.text.trim().isEmpty ? null : _unit.text.trim(),
        postalCode: postal,
        propertyType: _propertyType,
        country: _country,
        agencyId: _agencyId,
        landlordName: landlordName.isEmpty ? null : landlordName,
        landlordEmail: landlordEmail.isEmpty ? null : landlordEmail,
        bedrooms: int.tryParse(_bedrooms.text.trim()),
        bathrooms: int.tryParse(_bathrooms.text.trim()),
        areaSqft: int.tryParse(_areaSqft.text.trim()),
      );
      if (!mounted) return;
      final selectedAgency = widget.agencies
          .where((a) => a.id == _agencyId)
          .firstOrNull;
      Navigator.of(context).pop(
        NewPropertyResult(
          propertyId: result['id'] as String,
          address: result['address'] as String? ?? line1,
          propertyType: _propertyType,
          country: _country,
          postalCode: postal.isEmpty ? null : postal,
          bedrooms: int.tryParse(_bedrooms.text.trim()),
          bathrooms: int.tryParse(_bathrooms.text.trim()),
          agencyId: _agencyId,
          agencyName: selectedAgency?.name,
          landlordName:
              result['landlordName'] as String? ??
              (landlordName.isEmpty ? null : landlordName),
          landlordEmail:
              result['landlordEmail'] as String? ??
              (landlordEmail.isEmpty ? null : landlordEmail),
          goal: _goal,
          extractedAgreement: _hasAgreementStep ? _extractResult : null,
          agreementFiles: _hasAgreementStep ? _agreementFiles : null,
        ),
      );
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _chooseLandlordContact() async {
    final chosen = await Navigator.of(context).push<Contact>(
      MaterialPageRoute(
        builder: (_) => ContactPickerScreen(api: _api, role: 'LANDLORD'),
      ),
    );
    if (chosen == null || !mounted) return;
    setState(() {
      _landlordName.text = chosen.name;
      _landlordEmail.text = chosen.email ?? '';
    });
  }

  void _moveTo(_PropertyStep step) {
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      _step = step;
      _error = null;
    });
  }

  bool get _isLastStep => _step == _steps.last;

  bool get _showBottomFooter =>
      _step != _PropertyStep.agreement || _extractResult != null;

  void _next() {
    if (_saving || _extracting) return;
    if (!(_formKey.currentState?.validate() ?? true)) return;
    if (_isLastStep) {
      _submit();
    } else {
      final index = _steps.indexOf(_step);
      if (index >= 0 && index + 1 < _steps.length) {
        _moveTo(_steps[index + 1]);
      }
    }
  }

  void _back() {
    if (_saving || _extracting) return;
    final index = _steps.indexOf(_step);
    if (index <= 0) {
      Navigator.of(context).maybePop();
    } else {
      _moveTo(_steps[index - 1]);
    }
  }

  String? _postalError(String? value) {
    final postal = value?.trim() ?? '';
    if (_country == 'MY') {
      return RegExp(r'^\d{5}$').hasMatch(postal)
          ? null
          : 'Enter the 5-digit postcode.';
    }
    return RegExp(r'^\d{6}$').hasMatch(postal)
        ? null
        : 'Enter a 6-digit postal code.';
  }

  String? _optionalNumber(String? value, int min, int max) {
    final raw = value?.trim() ?? '';
    if (raw.isEmpty) return null;
    final number = int.tryParse(raw);
    return number != null && number >= min && number <= max
        ? null
        : 'Enter $min to $max.';
  }

  String? _optionalEmail(String? value) {
    final raw = value?.trim() ?? '';
    if (raw.isEmpty) return null;
    if (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(raw)) {
      return 'Enter a valid email address.';
    }
    return null;
  }

  String get _submitLabel => switch (_goal) {
    NewPropertyGoal.marketing => 'Create & add photos',
    NewPropertyGoal.renewal => 'Create & add renewal',
    NewPropertyGoal.ongoingTenancy => 'Create & add tenancy',
    NewPropertyGoal.checkIn => 'Create & start check-in',
    NewPropertyGoal.checkOut => 'Create & start check-out',
    NewPropertyGoal.propertyOnly => 'Create property',
  };

  String get _footerLabel {
    if (_step == _PropertyStep.agreement) return 'Continue to review & edit';
    if (!_isLastStep) return 'Next';
    return _saving ? 'Saving…' : _submitLabel;
  }

  Widget _buildDetailsFields(
    BuildContext context,
    List<(String, String)> types, {
    required bool showHeading,
  }) {
    final text = Theme.of(context).textTheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (showHeading) ...[
          const KiviloSectionHeading(title: 'Property details'),
          const SizedBox(height: kiviloHeadingGap),
        ],
        KiviloSelectField<String>(
          label: t.propertyType,
          value: _propertyType,
          enabled: !_saving,
          options: [
            for (final (value, label) in types)
              KiviloSelectOption(value: value, label: label),
          ],
          onChanged: (value) => setState(() {
            _propertyType = value;
            _typeSuggested = false;
          }),
        ),
        if (_typeSuggested) ...[
          const SizedBox(height: 8),
          Text(
            t.newPropertyTypeSuggested,
            style: text.bodySmall?.copyWith(color: context.kivilo.inkSecondary),
          ),
        ],
        const SizedBox(height: kiviloSectionGap),
        Text(t.unitDetailsOptional, style: text.titleSmall),
        const SizedBox(height: kiviloHeadingGap),
        LayoutBuilder(
          builder: (context, constraints) {
            final textScale = MediaQuery.textScalerOf(context).scale(14) / 14;
            Widget labeledMetric({
              required String keyName,
              required String label,
              required String hint,
              required TextEditingController controller,
              required FormFieldValidator<String> validator,
            }) => Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: text.labelMedium?.copyWith(
                    color: context.kivilo.inkSecondary,
                  ),
                ),
                const SizedBox(height: 6),
                TextFormField(
                  key: ValueKey(keyName),
                  controller: controller,
                  validator: validator,
                  keyboardType: TextInputType.number,
                  decoration: InputDecoration(
                    hintText: hint,
                    errorMaxLines: 3,
                  ),
                ),
              ],
            );
            final beds = labeledMetric(
              keyName: 'unit-beds',
              label: 'Beds',
              hint: '0',
              controller: _bedrooms,
              validator: (v) => _optionalNumber(v, 0, 20),
            );
            final baths = labeledMetric(
              keyName: 'unit-baths',
              label: 'Baths',
              hint: '0',
              controller: _bathrooms,
              validator: (v) => _optionalNumber(v, 0, 20),
            );
            final sqft = labeledMetric(
              keyName: 'unit-sqft',
              label: 'Sqft',
              hint: '950',
              controller: _areaSqft,
              validator: (v) => _optionalNumber(v, 100, 100000),
            );
            if (textScale >= 1.6 || constraints.maxWidth < 260) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  beds,
                  const SizedBox(height: 12),
                  baths,
                  const SizedBox(height: 12),
                  sqft,
                ],
              );
            }
            if (constraints.maxWidth < 330 || textScale >= 1.35) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(child: beds),
                      const SizedBox(width: 10),
                      Expanded(child: baths),
                    ],
                  ),
                  const SizedBox(height: 12),
                  sqft,
                ],
              );
            }
            return Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(child: beds),
                const SizedBox(width: 10),
                Expanded(child: baths),
                const SizedBox(width: 10),
                Expanded(child: sqft),
              ],
            );
          },
        ),
        const SizedBox(height: kiviloSectionGap),
        Text('Landlord (optional)', style: text.titleSmall),
        const SizedBox(height: 4),
        Text(
          t.newPropertyLandlordHelp,
          style: text.bodySmall?.copyWith(color: context.kivilo.inkSecondary),
        ),
        const SizedBox(height: kiviloHeadingGap),
        TextFormField(
          controller: _landlordName,
          decoration: InputDecoration(labelText: t.newLandlordName),
          validator: (value) {
            final name = value?.trim() ?? '';
            if (_landlordEmail.text.trim().isNotEmpty && name.isEmpty) {
              return 'Enter the landlord name.';
            }
            return null;
          },
        ),
        const SizedBox(height: 12),
        TextFormField(
          controller: _landlordEmail,
          keyboardType: TextInputType.emailAddress,
          decoration: InputDecoration(labelText: t.newLandlordEmail),
          validator: _optionalEmail,
        ),
        const SizedBox(height: kiviloButtonGap),
        TextButton.icon(
          onPressed: _saving ? null : _chooseLandlordContact,
          icon: const Icon(Icons.person_outline, size: 18),
          label: Text(t.chooseFromYourContacts),
        ),
      ],
    );
  }

  List<Widget> _buildAgreementStep(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;

    if (_extracting) {
      return [
        KiviloSectionHeading(
          title: _goal == NewPropertyGoal.renewal
              ? 'Have the renewal tenancy agreement?'
              : 'Do you already have the Tenancy Agreement?',
        ),
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            color: kivilo.surface,
            borderRadius: BorderRadius.circular(18),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              SizedBox(
                width: 28,
                height: 28,
                child: CircularProgressIndicator(
                  strokeWidth: 2.5,
                  color: kivilo.accent,
                ),
              ),
              const SizedBox(height: 14),
              Text(
                'Reading tenancy agreement...',
                textAlign: TextAlign.center,
                style: text.titleMedium,
              ),
              const SizedBox(height: 6),
              Text(
                'Extracting address, parties, dates, rent and key clauses.',
                textAlign: TextAlign.center,
                style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
              ),
              const SizedBox(height: 16),
              TextButton(
                style: kiviloTertiaryStyle(context),
                onPressed: _cancelExtractionAndEnterManually,
                child: const Text('Cancel and enter manually'),
              ),
            ],
          ),
        ),
      ];
    }

    final result = _extractResult;
    if (result != null) {
      final data = result.extracted;
      final currency = data.currency ?? currencyFor(_country);
      final symbol = currencySymbol(currency);
      final addressParts = [
        if (data.unit != null) data.unit!,
        if (data.addressLine1 != null) data.addressLine1!,
        if (data.postalCode != null) data.postalCode!,
      ];
      final formattedStart = AgreementExtractedData.formatDisplayDate(
        data.startDate,
      );
      final formattedEnd = AgreementExtractedData.formatDisplayDate(
        data.endDate,
      );
      final (String, String)? leaseRow =
          formattedStart != null && formattedEnd != null
          ? ('Lease period', '$formattedStart to $formattedEnd')
          : formattedStart != null
          ? ('Lease start', formattedStart)
          : formattedEnd != null
          ? ('Lease end', formattedEnd)
          : null;

      final rows = <(String, String, String?, bool)>[
        if (addressParts.isNotEmpty)
          ('Address', addressParts.join(', '), null, false),
        if (data.landlordName != null || data.landlordEmail != null)
          (
            'Landlord',
            data.landlordName ?? data.landlordEmail!,
            data.landlordName != null ? data.landlordEmail : null,
            false,
          ),
        if (data.tenantName != null || data.tenantEmail != null)
          (
            'Tenant',
            data.tenantName ?? data.tenantEmail!,
            data.tenantName != null ? data.tenantEmail : null,
            false,
          ),
        if (leaseRow != null) (leaseRow.$1, leaseRow.$2, null, true),
        if (data.monthlyRent != null)
          (
            'Monthly rent',
            '$symbol${AgreementExtractedData.formatDisplayAmount(data.monthlyRent)}',
            null,
            true,
          ),
        if (data.deposit != null)
          (
            'Deposit',
            '$symbol${AgreementExtractedData.formatDisplayAmount(data.deposit)}',
            null,
            true,
          ),
        if (data.minorRepairCap != null)
          (
            'Minor repair cap',
            '$symbol${AgreementExtractedData.formatDisplayAmount(data.minorRepairCap)}',
            null,
            true,
          ),
        if (data.airconServicing != null)
          ('Aircon servicing', data.airconServicing!, null, false),
      ];
      final detectedCountry = (data.country == 'SG' || data.country == 'MY')
          ? data.country
          : null;
      final showCountrySwitchPrompt =
          detectedCountry != null && detectedCountry != _country;
      final switchedFromWorkspace =
          !showCountrySwitchPrompt && _country != widget.country;

      return [
        const KiviloSectionHeading(
          title: 'Check what we found',
          subtitle:
              'We filled in the matching fields below. Continue to confirm or edit any detail.',
        ),
        if (showCountrySwitchPrompt) ...[
          const SizedBox(height: 12),
          KiviloNotice(
            tone: KiviloTone.info,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      Icons.info_outline,
                      size: 18,
                      color: kivilo.inkSecondary,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'This agreement looks like a ${detectedCountry == 'MY' ? 'Malaysia' : 'Singapore'} property. Switch to ${detectedCountry == 'MY' ? 'Malaysia' : 'Singapore'}?',
                        style: text.bodySmall?.copyWith(color: kivilo.ink),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                OutlinedButton(
                  onPressed: _saving
                      ? null
                      : () => _switchCountry(detectedCountry),
                  child: const Text('Switch'),
                ),
              ],
            ),
          ),
        ] else if (switchedFromWorkspace) ...[
          const SizedBox(height: 12),
          KiviloNotice(
            tone: KiviloTone.info,
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    'Switched to ${_country == 'MY' ? 'Malaysia' : 'Singapore'}.',
                    style: text.bodySmall?.copyWith(color: kivilo.ink),
                  ),
                ),
                TextButton(
                  onPressed: _saving
                      ? null
                      : () => _switchCountry(widget.country),
                  child: const Text('Switch back'),
                ),
              ],
            ),
          ),
        ],
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: kivilo.surface,
            borderRadius: BorderRadius.circular(18),
          ),
          child: rows.isEmpty
              ? Text(
                  'No tenancy details were detected in this file. You can enter them on the next steps.',
                  style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
                )
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (var i = 0; i < rows.length; i++) ...[
                      if (i > 0) ...[
                        const SizedBox(height: 10),
                        Divider(height: 1, color: kivilo.hairline),
                        const SizedBox(height: 10),
                      ],
                      _SummaryRow(
                        label: rows[i].$1,
                        value: rows[i].$2,
                        subtitle: rows[i].$3,
                        tabular: rows[i].$4,
                      ),
                    ],
                  ],
                ),
        ),
        if (result.flags.isEmpty && rows.isNotEmpty) ...[
          const SizedBox(height: 12),
          KiviloNotice(
            tone: KiviloTone.success,
            child: Row(
              children: [
                Icon(Icons.check_circle, size: 18, color: kivilo.green),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'No unusual clauses spotted. Review the details above before continuing.',
                    style: text.bodySmall?.copyWith(color: kivilo.ink),
                  ),
                ),
              ],
            ),
          ),
        ],
        if (result.flags.isNotEmpty) ...[
          const SizedBox(height: 16),
          KiviloNotice(
            tone: KiviloTone.warning,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Icon(
                      Icons.warning_amber_outlined,
                      size: 18,
                      color: kivilo.amber,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Heads up',
                        style: text.titleSmall?.copyWith(
                          color: kivilo.amber,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                for (var i = 0; i < result.flags.length; i++) ...[
                  if (i > 0) const SizedBox(height: 10),
                  _AgreementFlagItem(flag: result.flags[i]),
                ],
                const SizedBox(height: 12),
                Text(
                  result.disclaimer,
                  style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
                ),
              ],
            ),
          ),
        ],
        const SizedBox(height: 12),
        Center(
          child: TextButton(
            style: kiviloTertiaryStyle(context),
            onPressed: _saving
                ? null
                : () => setState(() {
                    _clearExtractedFields();
                    _error = null;
                  }),
            child: const Text('Replace file'),
          ),
        ),
      ];
    }

    return [
      KiviloSectionHeading(
        title: _goal == NewPropertyGoal.renewal
            ? 'Have the renewal tenancy agreement?'
            : 'Do you already have the Tenancy Agreement?',
        subtitle:
            'Upload the PDF or photos of the pages. Kivilo uses AI to fill in the address, parties, dates, rent and flag key clauses for you to review.',
      ),
      const SizedBox(height: 20),
      FilledButton.icon(
        onPressed: _saving ? null : _pickAndExtractPdf,
        icon: const Icon(Icons.description_outlined, size: 20),
        label: const Text('Upload PDF'),
      ),
      const SizedBox(height: 6),
      Text(
        'Works with iCloud, OneDrive, Google Drive and Dropbox.',
        textAlign: TextAlign.center,
        style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
      ),
      const SizedBox(height: 14),
      OutlinedButton.icon(
        onPressed: _saving ? null : _pickAndExtractPhotos,
        icon: const Icon(Icons.photo_camera_outlined, size: 20),
        label: const Text('Scan printed pages (photos)'),
      ),
      const SizedBox(height: 8),
      Center(
        child: TextButton(
          style: TextButton.styleFrom(
            backgroundColor: Colors.transparent,
            foregroundColor: kivilo.inkSecondary,
            minimumSize: const Size(44, 44),
            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
          ),
          onPressed: _saving ? null : () => _showCloudDriveHelp(context),
          child: const Text('Can\'t find OneDrive or Google Drive?'),
        ),
      ),
      const SizedBox(height: 8),
      Center(
        child: TextButton(
          style: kiviloTertiaryStyle(context),
          onPressed: _saving
              ? null
              : () {
                  if (_extractResult != null) {
                    _clearExtractedFields();
                  }
                  _moveTo(_PropertyStep.address);
                },
          child: const Text('Not yet, enter manually'),
        ),
      ),
      Text(
        'You can upload it anytime later.',
        textAlign: TextAlign.center,
        style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
      ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final kivilo = context.kivilo;
    final isMalaysia = _country == 'MY';
    final types = <(String, String)>[
      ('PRIVATE_NON_LANDED', 'Condo'),
      if (_country == 'SG') ('HDB', 'HDB'),
      ('LANDED', 'Landed'),
      ('COMMERCIAL', 'Commercial'),
    ];
    final currentIndex = _steps.indexOf(_step);
    final stepNumber = currentIndex < 0 ? 1 : currentIndex + 1;

    return PopScope<NewPropertyResult>(
      canPop: _step == _steps.first && !_saving && !_extracting,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && !_saving && !_extracting && _step != _steps.first) {
          _back();
        }
      },
      child: Scaffold(
        appBar: AppBar(
          leading: BackButton(
            onPressed: (_saving || _extracting) ? null : _back,
          ),
          title: const Text('New property'),
        ),
        bottomNavigationBar: _showBottomFooter
            ? AnimatedPadding(
                duration: const Duration(milliseconds: 120),
                padding: EdgeInsets.only(
                  bottom: MediaQuery.viewInsetsOf(context).bottom,
                ),
                child: KiviloActionFooter(
                  child: FilledButton(
                    onPressed: (_saving || _extracting) ? null : _next,
                    child: Text(_footerLabel),
                  ),
                ),
              )
            : null,
        body: KiviloContent(
          maxWidth: 720,
          child: Form(
            key: _formKey,
            child: SingleChildScrollView(
              key: ValueKey(_step),
              padding: kiviloScreenPadding,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                if (_step != _PropertyStep.goal) ...[
                  Text(
                    'Step $stepNumber of ${_steps.length}',
                    style: text.bodySmall?.copyWith(
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
                  ),
                  const SizedBox(height: 8),
                ],
                if (_step == _PropertyStep.team) ...[
                  KiviloSectionHeading(title: t.newWhoOwns),
                  const SizedBox(height: 12),
                  Material(
                    color: kivilo.surface,
                    borderRadius: BorderRadius.circular(16),
                    clipBehavior: Clip.antiAlias,
                    child: RadioGroup<String>(
                      groupValue: _agencyId ?? '',
                      onChanged: (id) =>
                          setState(() => _agencyId = id == '' ? null : id),
                      child: Column(
                        children: [
                          RadioListTile<String>(
                            value: '',
                            title: Text(t.workNoTeam),
                            subtitle: Text(t.newPersonalDetail),
                          ),
                          for (final agency in widget.agencies) ...[
                            Divider(
                              height: 1,
                              indent: 16,
                              endIndent: 16,
                              color: kivilo.hairline,
                            ),
                            RadioListTile<String>(
                              value: agency.id,
                              title: Text(agency.name),
                              subtitle: Text(t.newPropertyTeamVisibility),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ],
                if (_step == _PropertyStep.goal) ...[
                  const KiviloSectionHeading(title: 'What are you doing today?'),
                  const SizedBox(height: 12),
                  _GoalCard(
                    icon: Icons.photo_camera_outlined,
                    title: 'Market & stage a unit',
                    subtitle:
                        'Photos, virtual staging, listing copy and share links',
                    selected: _goal == NewPropertyGoal.marketing,
                    onTap: _saving
                        ? null
                        : () => _selectGoal(NewPropertyGoal.marketing),
                  ),
                  const SizedBox(height: 10),
                  _GoalCard(
                    icon: Icons.description_outlined,
                    title: 'Start a check-in',
                    subtitle: 'Photograph rooms and send for signature',
                    selected: _goal == NewPropertyGoal.checkIn,
                    onTap: _saving
                        ? null
                        : () => _selectGoal(NewPropertyGoal.checkIn),
                  ),
                  const SizedBox(height: 10),
                  _GoalCard(
                    icon: Icons.compare_arrows_outlined,
                    title: 'Start a check-out',
                    subtitle: 'Compare move-out condition and record findings',
                    selected: _goal == NewPropertyGoal.checkOut,
                    onTap: _saving
                        ? null
                        : () => _selectGoal(NewPropertyGoal.checkOut),
                  ),
                  const SizedBox(height: 10),
                  _GoalCard(
                    icon: Icons.sync,
                    title: 'Renew a tenancy',
                    subtitle: 'Upload renewal agreement and prepare lease forms',
                    selected: _goal == NewPropertyGoal.renewal,
                    onTap: _saving
                        ? null
                        : () => _selectGoal(NewPropertyGoal.renewal),
                  ),
                  const SizedBox(height: 10),
                  _GoalCard(
                    icon: Icons.key_outlined,
                    title: 'Track an active tenancy',
                    subtitle: 'Ongoing lease, repairs, documents and reminders',
                    selected: _goal == NewPropertyGoal.ongoingTenancy,
                    onTap: _saving
                        ? null
                        : () => _selectGoal(NewPropertyGoal.ongoingTenancy),
                  ),
                  const SizedBox(height: 14),
                  Center(
                    child: TextButton(
                      style: kiviloTertiaryStyle(context),
                      onPressed: _saving
                          ? null
                          : () {
                              _selectGoal(NewPropertyGoal.propertyOnly);
                              _moveTo(_PropertyStep.address);
                            },
                      child: const Text('Just save property'),
                    ),
                  ),
                ],
                if (_step == _PropertyStep.agreement)
                  ..._buildAgreementStep(context),
                if (_step == _PropertyStep.address) ...[
                  const KiviloSectionHeading(title: 'Address'),
                  if (_country != widget.country ||
                      (_extractResult?.extracted.country != null &&
                          (_extractResult!.extracted.country == 'SG' ||
                              _extractResult!.extracted.country == 'MY') &&
                          _extractResult!.extracted.country != _country)) ...[
                    const SizedBox(height: 10),
                    KiviloSegmentedControl<String>(
                      value: _country,
                      options: const [
                        KiviloSegmentOption(value: 'SG', label: 'Singapore'),
                        KiviloSegmentOption(value: 'MY', label: 'Malaysia'),
                      ],
                      onChanged: _saving
                          ? null
                          : (value) {
                              if (value != null) _switchCountry(value);
                            },
                    ),
                  ],
                  const SizedBox(height: 8),
                  TextField(
                    controller: _search,
                    onChanged: _onSearchChanged,
                    decoration: InputDecoration(
                      labelText: isMalaysia
                          ? 'Search condo, street, or 5-digit postcode'
                          : 'Search address or postal code',
                      hintText: isMalaysia
                          ? 'e.g. Arcoris Mont Kiara or 50480'
                          : 'e.g. 8 Scotts Road or 228238',
                      suffixIcon: _searching
                          ? const Padding(
                              padding: EdgeInsets.all(12),
                              child: SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                ),
                              ),
                            )
                          : null,
                    ),
                  ),
                  if (_matches.isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Card(
                      clipBehavior: Clip.antiAlias,
                      child: Column(
                        children: [
                          for (
                            var i = 0;
                            i < _matches.length && i < 5;
                            i++
                          ) ...[
                            if (i > 0) const Divider(height: 1),
                            ListTile(
                              dense: true,
                              title: Text(_matches[i].line1),
                              subtitle: Text(
                                [
                                  _matches[i].postalCode,
                                  ?_matches[i].suggestedSubType,
                                ].join(', '),
                              ),
                              onTap: () => _selectAddress(_matches[i]),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _line1,
                    maxLength: 160,
                    validator: (value) {
                      final trimmed = value?.trim() ?? '';
                      if (trimmed.length < 3) {
                        return 'Enter the street address.';
                      }
                      if (trimmed.length > 160) {
                        return 'Street address must be 160 characters or fewer.';
                      }
                      return null;
                    },
                    textCapitalization: TextCapitalization.words,
                    decoration: InputDecoration(
                      labelText: 'Street address',
                      counterText: '',
                      errorMaxLines: 3,
                      hintText: isMalaysia
                          ? 'Arcoris Mont Kiara, Jalan Kiara'
                          : '12 Marina Way',
                    ),
                  ),
                  const SizedBox(height: 12),
                  LayoutBuilder(
                    builder: (context, constraints) {
                      final scale =
                          MediaQuery.textScalerOf(context).scale(14) / 14;
                      final unitField = TextFormField(
                        controller: _unit,
                        maxLength: 32,
                        validator: (value) =>
                            (value?.trim().length ?? 0) > 32
                            ? 'Unit must be 32 characters or fewer.'
                            : null,
                        decoration: const InputDecoration(
                          labelText: 'Unit (optional)',
                          hintText: '#16-06',
                          counterText: '',
                          errorMaxLines: 3,
                        ),
                      );
                      final postalField = TextFormField(
                        controller: _postal,
                        validator: _postalError,
                        keyboardType: TextInputType.number,
                        decoration: InputDecoration(
                          labelText: isMalaysia ? 'Postcode' : 'Postal code',
                          hintText: isMalaysia ? '50480' : '228238',
                          errorMaxLines: 3,
                        ),
                      );
                      if (constraints.maxWidth < 330 || scale >= 1.35) {
                        return Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            unitField,
                            const SizedBox(height: 12),
                            postalField,
                          ],
                        );
                      }
                      return Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(child: unitField),
                          const SizedBox(width: 12),
                          Expanded(child: postalField),
                        ],
                      );
                    },
                  ),
                  if (_skipsDetailsStep) ...[
                    const SizedBox(height: 16),
                    Material(
                      color: Colors.transparent,
                      child: InkWell(
                        borderRadius: BorderRadius.circular(14),
                        onTap: _saving
                            ? null
                            : () => setState(
                                () => _showMarketingOptionalDetails =
                                    !_showMarketingOptionalDetails,
                              ),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 4,
                            vertical: 10,
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  'Add unit size or landlord (optional)',
                                  style: text.labelLarge?.copyWith(
                                    color: kivilo.accent,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              AnimatedRotation(
                                turns: _showMarketingOptionalDetails ? 0.5 : 0,
                                duration: const Duration(milliseconds: 180),
                                child: Icon(
                                  Icons.keyboard_arrow_down_rounded,
                                  color: kivilo.accent,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                    if (_showMarketingOptionalDetails) ...[
                      const SizedBox(height: 12),
                      _buildDetailsFields(context, types, showHeading: false),
                    ],
                  ],
                ],
                if (_step == _PropertyStep.details)
                  _buildDetailsFields(context, types, showHeading: true),
                if (_error != null) ...[
                  const SizedBox(height: 16),
                  KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
                ],
              ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _GoalCard extends StatelessWidget {
  const _GoalCard({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.selected,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Material(
      color: selected ? kivilo.roseBlush : kivilo.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: selected
            ? BorderSide(color: kivilo.accent, width: 1.5)
            : BorderSide.none,
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap == null
            ? null
            : () {
                HapticFeedback.selectionClick();
                onTap!();
              },
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
          child: Row(
            children: [
              Icon(
                icon,
                color: selected ? kivilo.accent : kivilo.inkSecondary,
                size: 22,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: text.titleSmall?.copyWith(
                        color: selected ? kivilo.accent : kivilo.ink,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(subtitle, style: text.bodySmall),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Icon(
                selected ? Icons.check_circle : Icons.circle_outlined,
                color: selected ? kivilo.accent : kivilo.inkSubtle,
                size: 20,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SummaryRow extends StatelessWidget {
  const _SummaryRow({
    required this.label,
    required this.value,
    this.subtitle,
    this.tabular = false,
  });

  final String label;
  final String value;
  final String? subtitle;
  final bool tabular;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final kivilo = context.kivilo;
    return LayoutBuilder(
      builder: (context, constraints) {
        final scale = MediaQuery.textScalerOf(context).scale(14) / 14;
        final valueStyle = text.bodyMedium?.copyWith(
          color: kivilo.ink,
          fontWeight: FontWeight.w600,
          fontFeatures: tabular ? const [FontFeature.tabularFigures()] : null,
        );
        final subtitleStyle = text.bodySmall?.copyWith(
          color: kivilo.inkSecondary,
          fontWeight: FontWeight.w400,
        );
        if (constraints.maxWidth < 290 || scale >= 1.35) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
              ),
              const SizedBox(height: 2),
              Text(value, style: valueStyle),
              if (subtitle != null) ...[
                const SizedBox(height: 2),
                Text(subtitle!, style: subtitleStyle),
              ],
            ],
          );
        }
        return Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
              width: 112,
              child: Text(
                label,
                style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(value, textAlign: TextAlign.end, style: valueStyle),
                  if (subtitle != null) ...[
                    const SizedBox(height: 2),
                    Text(
                      subtitle!,
                      textAlign: TextAlign.end,
                      style: subtitleStyle,
                    ),
                  ],
                ],
              ),
            ),
          ],
        );
      },
    );
  }
}

class _AgreementFlagItem extends StatelessWidget {
  const _AgreementFlagItem({required this.flag});

  final AgreementFlag flag;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final kivilo = context.kivilo;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 6,
          runSpacing: 4,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text(
              flag.title,
              style: text.titleSmall?.copyWith(
                color: kivilo.ink,
                fontWeight: FontWeight.w600,
              ),
            ),
            if (flag.clauseRef != null)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                decoration: BoxDecoration(
                  color: kivilo.amber.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(99),
                ),
                child: Text(
                  flag.clauseRef!,
                  style: text.labelSmall?.copyWith(
                    color: kivilo.amber,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
              ),
          ],
        ),
        if (flag.detail.isNotEmpty) ...[
          const SizedBox(height: 2),
          Text(
            flag.detail,
            style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
          ),
        ],
      ],
    );
  }
}
