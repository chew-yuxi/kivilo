import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../l10n/l10n.dart';
import '../models/agreement_extract.dart';
import '../models/property_work.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/capture_queue.dart';
import '../services/play_billing.dart';
import '../services/store_billing.dart';
import 'billing_screen.dart';
import 'contact_picker_screen.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';
import '../ui/tenancy_period.dart';

/// Adds an active or ongoing tenancy to an existing property without requiring
/// a check-in or check-out report first.
class NewTenancyScreen extends StatefulWidget {
  const NewTenancyScreen({
    super.key,
    this.api,
    required this.propertyId,
    required this.address,
    required this.currency,
    this.country,
    this.isRenewal = false,
    this.defaultLandlordName,
    this.defaultLandlordEmail,
    this.billing,
    this.agencyId,
    this.initialAgreement,
    this.initialAgreementFiles,
  });

  final Api? api;
  final String propertyId;
  final String address;
  final String currency;
  final String? country;
  final bool isRenewal;
  final String? defaultLandlordName;
  final String? defaultLandlordEmail;
  final StoreBilling? billing;
  final String? agencyId;
  final AgreementExtractResult? initialAgreement;
  final List<XFile>? initialAgreementFiles;

  @override
  State<NewTenancyScreen> createState() => _NewTenancyScreenState();
}

class _NewTenancyScreenState extends State<NewTenancyScreen> {
  final _form = GlobalKey<FormState>();
  late final _api = widget.api ?? Api();
  late final _landlordName = TextEditingController(
    text: (widget.defaultLandlordName?.trim().isNotEmpty == true)
        ? widget.defaultLandlordName!
        : (widget.initialAgreement?.extracted.landlordName ?? ''),
  );
  late final _landlordEmail = TextEditingController(
    text: (widget.defaultLandlordEmail?.trim().isNotEmpty == true)
        ? widget.defaultLandlordEmail!
        : (widget.initialAgreement?.extracted.landlordEmail ?? ''),
  );
  late final _tenantName = TextEditingController(
    text: widget.initialAgreement?.extracted.tenantName ?? '',
  );
  late final _tenantEmail = TextEditingController(
    text: widget.initialAgreement?.extracted.tenantEmail ?? '',
  );
  late final _monthlyRent = TextEditingController(
    text:
        AgreementExtractedData.formatAmount(
          widget.initialAgreement?.extracted.monthlyRent,
        ) ??
        '',
  );
  late final _deposit = TextEditingController(
    text:
        AgreementExtractedData.formatAmount(
          widget.initialAgreement?.extracted.deposit,
        ) ??
        '',
  );
  late final _minorRepairCap = TextEditingController(
    text:
        AgreementExtractedData.formatAmount(
          widget.initialAgreement?.extracted.minorRepairCap,
        ) ??
        '',
  );

  late DateTime _startDate =
      AgreementExtractedData.parseIsoDate(
        widget.initialAgreement?.extracted.startDate,
      ) ??
      _today();
  late DateTime _endDate = _initialEndDate();
  late int _termYears = matchingTenancyYears(_startDate, _endDate);
  bool _saving = false;
  String? _error;
  bool _planLimitError = false;

  DateTime _initialEndDate() {
    final parsedEnd = AgreementExtractedData.parseIsoDate(
      widget.initialAgreement?.extracted.endDate,
    );
    if (parsedEnd != null && parsedEnd.isAfter(_startDate)) {
      return parsedEnd;
    }
    return tenancyEndDate(_startDate, 1);
  }

  StoreBilling? get _billing =>
      widget.billing ?? AppleBilling.current ?? PlayBilling.current;

  Future<void> _openUpgrade() async {
    final billing = _billing;
    if (billing == null || !mounted) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => BillingScreen(
          api: _api,
          billing: billing,
          initialWorkspace: widget.agencyId ?? 'personal',
        ),
      ),
    );
    if (mounted) {
      setState(() {
        _error = null;
        _planLimitError = false;
      });
    }
  }

  static DateTime _today() {
    final now = DateTime.now();
    return DateTime(now.year, now.month, now.day);
  }

  @override
  void dispose() {
    _landlordName.dispose();
    _landlordEmail.dispose();
    _tenantName.dispose();
    _tenantEmail.dispose();
    _monthlyRent.dispose();
    _deposit.dispose();
    _minorRepairCap.dispose();
    super.dispose();
  }

  String _iso(DateTime date) =>
      '${date.year.toString().padLeft(4, '0')}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';

  Future<void> _pickDate(bool start) async {
    final selected = await pickTenancyDate(
      context,
      start ? _startDate : _endDate,
    );
    if (selected != null && mounted) {
      setState(() {
        if (start) {
          _startDate = selected;
          if (_termYears > 0) _endDate = tenancyEndDate(selected, _termYears);
        } else {
          _termYears = matchingTenancyYears(_startDate, selected);
          _endDate = selected;
        }
        _error = null;
      });
    }
  }

  String? _emailError(String? value) {
    final email = value?.trim() ?? '';
    if (email.isNotEmpty &&
        !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(email)) {
      return 'Enter a valid email address';
    }
    return null;
  }

  String? _moneyError(String? value) {
    if (value == null || value.trim().isEmpty) return null;
    if (!RegExp(r'^\d{1,8}(\.\d{1,2})?$').hasMatch(value.trim())) {
      return 'Enter a valid ${widget.currency} amount with up to 2 decimals';
    }
    return null;
  }

  Future<void> _chooseContact(
    String role,
    TextEditingController name,
    TextEditingController email,
  ) async {
    final chosen = await Navigator.of(context).push<Contact>(
      MaterialPageRoute(
        builder: (_) => ContactPickerScreen(api: _api, role: role),
      ),
    );
    if (chosen == null || !mounted) return;
    setState(() {
      name.text = chosen.name;
      email.text = chosen.email ?? '';
    });
  }

  Future<void> _save() async {
    FocusManager.instance.primaryFocus?.unfocus();
    if (_saving || !_form.currentState!.validate()) return;
    if (!_endDate.isAfter(_startDate)) {
      setState(() => _error = 'The tenancy must end after it starts');
      return;
    }
    final landlordName = _landlordName.text.trim();
    final landlordEmail = _landlordEmail.text.trim().toLowerCase();
    final tenantName = _tenantName.text.trim();
    final tenantEmail = _tenantEmail.text.trim().toLowerCase();
    if (landlordEmail.isNotEmpty && landlordEmail == tenantEmail) {
      setState(
        () => _error = 'The landlord and tenant need different email addresses',
      );
      return;
    }

    final defaultName = widget.defaultLandlordName?.trim() ?? '';
    final defaultEmail =
        widget.defaultLandlordEmail?.trim().toLowerCase() ?? '';
    final reuseLandlord =
        defaultName.isNotEmpty &&
        landlordName == defaultName &&
        landlordEmail == defaultEmail;

    setState(() {
      _saving = true;
      _error = null;
      _planLimitError = false;
    });
    try {
      final created = await _api.createOngoingTenancy(widget.propertyId, {
        if (reuseLandlord) 'sameLandlord': true,
        if (!reuseLandlord) ...{
          'landlordName': landlordName,
          'landlordEmail': landlordEmail.isEmpty ? null : landlordEmail,
        },
        'tenantName': tenantName,
        'tenantEmail': tenantEmail.isEmpty ? null : tenantEmail,
        'startDate': _iso(_startDate),
        'endDate': _iso(_endDate),
        'monthlyRent': _monthlyRent.text.trim(),
        'deposit': _deposit.text.trim(),
        if (_minorRepairCap.text.trim().isNotEmpty)
          'minorRepairCap': _minorRepairCap.text.trim(),
        'preservesBlankAmounts': true,
        if (widget.isRenewal) 'isRenewal': true,
      });
      final files = widget.initialAgreementFiles;
      final tenancyId = created['id'] as String?;
      if (files != null && files.isNotEmpty) {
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
        } else {
          final attached =
              tenancyId != null &&
              tenancyId.isNotEmpty &&
              await _api.attachAgreementFileBestEffort(
                tenancyId: tenancyId,
                file: files.first,
                clientId: newCaptureId(),
              );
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
      }
      if (mounted) {
        Navigator.of(context).pop(widget.isRenewal ? tenancyId : true);
      }
    } catch (error) {
      if (mounted) {
        setState(() {
          _error = plainError(error);
          _planLimitError = isPlanLimitError(error);
        });
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final palette = context.kivilo;
    final rawCountry = widget.country?.trim().toUpperCase();
    final effectiveCountry = (rawCountry == null || rawCountry.isEmpty)
        ? null
        : rawCountry;
    final isSingapore =
        effectiveCountry == 'SG' ||
        (effectiveCountry == null && widget.currency.toUpperCase() == 'SGD');
    return PopScope<void>(
      canPop: !_saving,
      child: Scaffold(
        appBar: AppBar(
          title: Text(
            widget.isRenewal ? 'Renewal tenancy' : 'Add ongoing tenancy',
          ),
        ),
        body: KiviloContent(
          maxWidth: 720,
          child: Form(
            key: _form,
            child: ListView(
              padding: kiviloScreenPadding,
              children: [
                Text(widget.address, style: text.titleLarge),
                const SizedBox(height: 6),
                Text(
                  widget.isRenewal
                      ? (isSingapore
                            ? 'Save the renewed lease terms and continue straight into CEA forms and compliance.'
                            : 'Save the renewed lease terms to track this tenancy.')
                      : 'Track repairs, documents, and renewals without needing a check-in report first.',
                  style: text.bodySmall?.copyWith(color: palette.inkSecondary),
                ),
                if (widget.initialAgreement case final agreement?
                    when agreement.flags.isNotEmpty) ...[
                  const SizedBox(height: 16),
                  _TenancyAgreementHeadsUpBanner(agreement: agreement),
                ],
                const SizedBox(height: 20),
                const KiviloSectionHeading(title: 'Landlord & tenant'),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _landlordName,
                  enabled: !_saving,
                  decoration: InputDecoration(labelText: t.newLandlordName),
                  validator: (value) => (value?.trim().isEmpty ?? true)
                      ? 'Enter the landlord name'
                      : null,
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _landlordEmail,
                  enabled: !_saving,
                  decoration: InputDecoration(
                    labelText: t.landlordEmailOptional,
                    hintText: t.notProvided,
                  ),
                  keyboardType: TextInputType.emailAddress,
                  validator: _emailError,
                ),
                const SizedBox(height: kiviloButtonGap),
                TextButton.icon(
                  onPressed: _saving
                      ? null
                      : () => _chooseContact(
                          'LANDLORD',
                          _landlordName,
                          _landlordEmail,
                        ),
                  icon: const Icon(Icons.person_outline, size: 18),
                  label: Text(t.chooseFromYourContacts),
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _tenantName,
                  enabled: !_saving,
                  decoration: InputDecoration(labelText: t.newTenantName),
                  validator: (value) => (value?.trim().isEmpty ?? true)
                      ? 'Enter the tenant name'
                      : null,
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _tenantEmail,
                  enabled: !_saving,
                  decoration: InputDecoration(
                    labelText: t.tenantEmailOptional,
                    hintText: t.notProvided,
                  ),
                  keyboardType: TextInputType.emailAddress,
                  validator: _emailError,
                ),
                const SizedBox(height: kiviloButtonGap),
                TextButton.icon(
                  onPressed: _saving
                      ? null
                      : () => _chooseContact(
                          'TENANT',
                          _tenantName,
                          _tenantEmail,
                        ),
                  icon: const Icon(Icons.person_outline, size: 18),
                  label: Text(t.chooseFromYourContacts),
                ),
                const SizedBox(height: 28),
                const KiviloSectionHeading(title: 'Lease dates'),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    ChoiceChip(
                      label: Text(t.oneYear),
                      selected: _termYears == 1,
                      onSelected: _saving
                          ? null
                          : (_) => setState(() {
                              _termYears = 1;
                              _endDate = tenancyEndDate(_startDate, 1);
                              _error = null;
                            }),
                    ),
                    ChoiceChip(
                      label: Text(t.twoYears),
                      selected: _termYears == 2,
                      onSelected: _saving
                          ? null
                          : (_) => setState(() {
                              _termYears = 2;
                              _endDate = tenancyEndDate(_startDate, 2);
                              _error = null;
                            }),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                LayoutBuilder(
                  builder: (context, constraints) {
                    final scale =
                        MediaQuery.textScalerOf(context).scale(14) / 14;
                    final startsBtn = _DatePickButton(
                      label: 'Starts',
                      value: _iso(_startDate),
                      onPressed: _saving ? null : () => _pickDate(true),
                    );
                    final endsBtn = _DatePickButton(
                      label: 'Ends',
                      value: _iso(_endDate),
                      onPressed: _saving ? null : () => _pickDate(false),
                    );
                    if (constraints.maxWidth < 330 || scale >= 1.35) {
                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          startsBtn,
                          const SizedBox(height: 12),
                          endsBtn,
                        ],
                      );
                    }
                    return Row(
                      children: [
                        Expanded(child: startsBtn),
                        const SizedBox(width: 12),
                        Expanded(child: endsBtn),
                      ],
                    );
                  },
                ),
                const SizedBox(height: 28),
                const KiviloSectionHeading(title: 'Lease amounts (optional)'),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _monthlyRent,
                  enabled: !_saving,
                  decoration: InputDecoration(
                    labelText: t.newMonthlyRent(widget.currency),
                  ),
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  validator: _moneyError,
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _deposit,
                  enabled: !_saving,
                  decoration: InputDecoration(
                    labelText: t.newDeposit(widget.currency),
                  ),
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  validator: _moneyError,
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _minorRepairCap,
                  enabled: !_saving,
                  decoration: InputDecoration(
                    labelText: 'Minor repair cap (${widget.currency}, optional)',
                  ),
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  validator: _moneyError,
                ),
                if (_error != null) ...[
                  const SizedBox(height: 16),
                  KiviloNotice(
                    tone: KiviloTone.error,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(_error!),
                        if (_planLimitError && _billing != null) ...[
                          const SizedBox(height: 12),
                          FilledButton(
                            onPressed: _saving ? null : _openUpgrade,
                            child: Text(t.upgradeToPro),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 24),
                FilledButton(
                  onPressed: _saving ? null : _save,
                  child: Text(
                    _saving
                        ? t.saving
                        : widget.isRenewal
                        ? (isSingapore
                              ? 'Save renewal & open CEA forms'
                              : 'Add renewal tenancy')
                        : 'Add ongoing tenancy',
                  ),
                ),
                const SizedBox(height: 12),
                SizedBox(
                  height: 4,
                  child: _saving ? const LinearProgressIndicator() : null,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _DatePickButton extends StatelessWidget {
  const _DatePickButton({
    required this.label,
    required this.value,
    required this.onPressed,
  });

  final String label;
  final String value;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => OutlinedButton.icon(
    onPressed: onPressed,
    icon: const Icon(Icons.calendar_today_outlined, size: 16),
    label: Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Column(
        children: [
          Text(label),
          const SizedBox(height: 2),
          Text(
            value,
            style: const TextStyle(
              fontFeatures: [FontFeature.tabularFigures()],
            ),
          ),
        ],
      ),
    ),
  );
}

class _TenancyAgreementHeadsUpBanner extends StatelessWidget {
  const _TenancyAgreementHeadsUpBanner({required this.agreement});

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
