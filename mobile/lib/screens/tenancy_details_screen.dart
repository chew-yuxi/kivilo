import '../l10n/l10n.dart';
import 'package:flutter/material.dart';

import '../models/property_work.dart';
import '../services/api.dart';
import '../ui/tenancy_period.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';

class TenancyDetailsScreen extends StatefulWidget {
  const TenancyDetailsScreen({
    super.key,
    required this.property,
    required this.term,
    this.api,
  });

  final PropertyOverview property;
  final PropertyTerm term;
  final Api? api;

  @override
  State<TenancyDetailsScreen> createState() => _TenancyDetailsScreenState();
}

class _TenancyDetailsScreenState extends State<TenancyDetailsScreen> {
  final _form = GlobalKey<FormState>();
  late final _api = widget.api ?? Api();
  late final _line1 = TextEditingController(text: widget.property.line1);
  late final _unit = TextEditingController(text: widget.property.unit ?? '');
  late final _postalCode = TextEditingController(
    text: widget.property.postalCode,
  );
  late String _propertyType = widget.property.propertyType;
  late final _landlordName = TextEditingController(text: widget.term.landlord);
  late final _landlordEmail = TextEditingController(
    text: widget.term.landlordEmail ?? '',
  );
  late final _tenantName = TextEditingController(text: widget.term.tenant);
  late final _tenantEmail = TextEditingController(
    text: widget.term.tenantEmail ?? '',
  );
  late final _monthlyRent = TextEditingController(
    text: widget.term.monthlyRent ?? '',
  );
  late final _deposit = TextEditingController(text: widget.term.deposit ?? '');
  late DateTime _startDate = DateTime.parse(widget.term.startDate);
  late int _termYears = matchingTenancyYears(_startDate, _endDate);
  late DateTime _endDate = DateTime.parse(widget.term.endDate);
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _line1.dispose();
    _unit.dispose();
    _postalCode.dispose();
    _landlordName.dispose();
    _landlordEmail.dispose();
    _tenantName.dispose();
    _tenantEmail.dispose();
    _monthlyRent.dispose();
    _deposit.dispose();
    super.dispose();
  }

  String _iso(DateTime date) =>
      '${date.year.toString().padLeft(4, '0')}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';

  Future<void> _pickDate(bool start) async {
    final selected = await pickTenancyDate(context, start ? _startDate : _endDate);
    if (selected != null && mounted) {
      setState(() {
        if (start) {
          _startDate = selected;
          if (_termYears > 0) _endDate = tenancyEndDate(selected, _termYears);
        } else {
          _termYears = 0;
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

  bool get _malaysia => widget.property.country == 'MY';

  String? _moneyError(String? value) {
    if (value == null || value.trim().isEmpty) return null;
    if (!RegExp(r'^\d{1,8}(\.\d{1,2})?$').hasMatch(value.trim())) {
      return 'Enter a valid ${widget.property.currency} amount with up to 2 decimals';
    }
    return null;
  }

  String? _postalCodeError(String? value) {
    final text = value?.trim() ?? '';
    if (text.isEmpty) {
      return _malaysia ? 'Enter the postcode' : 'Enter the postal code';
    }
    if (_malaysia && !RegExp(r'^\d{5}$').hasMatch(text)) {
      return t.malaysianPostcodeLength;
    }
    return null;
  }

  Future<void> _save() async {
    FocusManager.instance.primaryFocus?.unfocus();
    if (!_form.currentState!.validate()) return;
    if (!_endDate.isAfter(_startDate)) {
      setState(() => _error = 'The tenancy must end after it starts.');
      return;
    }
    final landlordEmail = _landlordEmail.text.trim().toLowerCase();
    final tenantEmail = _tenantEmail.text.trim().toLowerCase();
    if (landlordEmail.isNotEmpty && landlordEmail == tenantEmail) {
      setState(
        () =>
            _error = 'The landlord and tenant need different email addresses.',
      );
      return;
    }
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: Text(t.saveTenancyChanges),
        content: Text(t.theseDetailsIdentifyTheTenancyAndIts),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(t.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(t.saveChanges),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await _api.updateTenancyDetails(widget.term.tenancyId, {
        'line1': _line1.text.trim(),
        'unit': _unit.text.trim().isEmpty ? null : _unit.text.trim(),
        'postalCode': _postalCode.text.trim(),
        'propertyType': _propertyType,
        'landlordName': _landlordName.text.trim(),
        'landlordEmail': landlordEmail.isEmpty ? null : landlordEmail,
        'tenantName': _tenantName.text.trim(),
        'tenantEmail': tenantEmail.isEmpty ? null : tenantEmail,
        'startDate': _iso(_startDate),
        'endDate': _iso(_endDate),
        'preservesBlankAmounts': true,
        'monthlyRent': _monthlyRent.text.trim(),
        'deposit': _deposit.text.trim(),
      });
      if (mounted) Navigator.pop(context, true);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => PopScope<void>(
    canPop: !_busy,
    child: Scaffold(
      appBar: AppBar(title: Text(t.tenancyDetails)),
      body: KiviloContent(
        maxWidth: 720,
        child: Form(
          key: _form,
          child: ListView(
            padding: kiviloScreenPadding,
            children: [
              Text(
                widget.property.address,
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 24),
              KiviloSectionHeading(
                title: t.newProperty,
                subtitle: t.theAddressAndTypePrintedOnThe,
              ),
              const SizedBox(height: kiviloHeadingGap),
              if (!widget.property.canEditPropertyDetails) ...[
                KiviloNotice(
                  tone: KiviloTone.info,
                  child: Text(
                    widget.property.propertyDetailsLockedReason ??
                        'These property details are available to view but cannot be edited.',
                  ),
                ),
                const SizedBox(height: 16),
              ],
              TextFormField(
                controller: _line1,
                readOnly: !widget.property.canEditPropertyDetails,
                decoration: InputDecoration(labelText: t.newAddress),
                validator: (value) => (value?.trim().isEmpty ?? true)
                    ? 'Enter the property address'
                    : null,
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _unit,
                readOnly: !widget.property.canEditPropertyDetails,
                decoration: InputDecoration(labelText: t.unitOptional),
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _postalCode,
                readOnly: !widget.property.canEditPropertyDetails,
                decoration: InputDecoration(
                  labelText: _malaysia ? t.postcode : t.newPostalCode,
                ),
                keyboardType: TextInputType.number,
                validator: _postalCodeError,
              ),
              const SizedBox(height: 16),
              KiviloSelectField<String>(
                label: t.propertyType,
                value: _propertyType,
                enabled: widget.property.canEditPropertyDetails,
                options: [
                  KiviloSelectOption(
                    value: 'PRIVATE_NON_LANDED',
                    label: _malaysia
                        ? t.condominiumOrApartment
                        : t.propertyTypePrivate,
                  ),
                  // Public housing is Singapore's; the server refuses it in Malaysia.
                  if (!_malaysia)
                    const KiviloSelectOption(value: 'HDB', label: 'HDB'),
                  KiviloSelectOption(
                    value: 'LANDED',
                    label: t.propertyTypeLanded,
                  ),
                  KiviloSelectOption(
                    value: 'COMMERCIAL',
                    label: t.propertyTypeCommercial,
                  ),
                ],
                onChanged: (value) => setState(() => _propertyType = value),
              ),
              const SizedBox(height: 32),
              if (!widget.term.canEditDetails) ...[
                KiviloNotice(
                  tone: KiviloTone.info,
                  child: Text(
                    widget.term.detailsLockedReason ??
                        'These details are available to view but cannot be edited.',
                  ),
                ),
                const SizedBox(height: 24),
              ],
              KiviloSectionHeading(
                title: t.newPeople,
                subtitle: t.addAnEmailSoEachPartyCan,
              ),
              const SizedBox(height: kiviloHeadingGap),
              TextFormField(
                controller: _landlordName,
                readOnly: !widget.term.canEditDetails,
                decoration: InputDecoration(labelText: t.newLandlordName),
                validator: (value) => (value?.trim().isEmpty ?? true)
                    ? 'Enter the landlord name'
                    : null,
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _landlordEmail,
                readOnly: !widget.term.canEditDetails,
                decoration: InputDecoration(
                  labelText: t.landlordEmailOptional,
                  hintText: t.notProvided,
                ),
                keyboardType: TextInputType.emailAddress,
                validator: _emailError,
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _tenantName,
                readOnly: !widget.term.canEditDetails,
                decoration: InputDecoration(labelText: t.newTenantName),
                validator: (value) => (value?.trim().isEmpty ?? true)
                    ? 'Enter the tenant name'
                    : null,
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _tenantEmail,
                readOnly: !widget.term.canEditDetails,
                decoration: InputDecoration(
                  labelText: t.tenantEmailOptional,
                  hintText: t.notProvided,
                ),
                keyboardType: TextInputType.emailAddress,
                validator: _emailError,
              ),
              const SizedBox(height: 32),
              KiviloSectionHeading(title: t.newTenancy),
              const SizedBox(height: kiviloHeadingGap),
              TenancyLengthPicker(
                years: _termYears,
                onChanged: _busy || !widget.term.canEditDetails ? null : (years) => setState(() {
                  _termYears = years;
                  if (years > 0) _endDate = tenancyEndDate(_startDate, years);
                }),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: _dateButton(
                      'Starts',
                      _startDate,
                      () => _pickDate(true),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: _dateButton(
                      'Ends',
                      _endDate,
                      () => _pickDate(false),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _monthlyRent,
                readOnly: !widget.term.canEditDetails,
                decoration: InputDecoration(
                  labelText: t.newMonthlyRent(widget.property.currency),
                ),
                keyboardType: const TextInputType.numberWithOptions(
                  decimal: true,
                ),
                validator: _moneyError,
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _deposit,
                readOnly: !widget.term.canEditDetails,
                decoration: InputDecoration(
                  labelText: t.newDeposit(widget.property.currency),
                ),
                keyboardType: const TextInputType.numberWithOptions(
                  decimal: true,
                ),
                validator: _moneyError,
              ),
              if (_error != null) ...[
                const SizedBox(height: 16),
                KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
              ],
              if (widget.term.canEditDetails ||
                  widget.property.canEditPropertyDetails) ...[
                const SizedBox(height: 24),
                FilledButton(
                  onPressed: _busy ? null : _save,
                  child: Text(_busy ? t.saving : t.saveDetails),
                ),
                const SizedBox(height: 12),
                SizedBox(
                  height: 4,
                  child: _busy ? const LinearProgressIndicator() : null,
                ),
              ],
            ],
          ),
        ),
      ),
    ),
  );

  Widget _dateButton(String label, DateTime date, VoidCallback onPressed) =>
      OutlinedButton(
        onPressed: _busy || !widget.term.canEditDetails ? null : onPressed,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Column(
            children: [
              Text(label),
              const SizedBox(height: 2),
              Text(_iso(date)),
            ],
          ),
        ),
      );
}
