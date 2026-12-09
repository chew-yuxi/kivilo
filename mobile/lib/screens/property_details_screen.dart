import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../models/property_work.dart';
import '../services/api.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import 'contact_picker_screen.dart';

class PropertyDetailsScreen extends StatefulWidget {
  const PropertyDetailsScreen({
    super.key,
    required this.property,
    this.api,
  });

  final PropertyOverview property;
  final Api? api;

  @override
  State<PropertyDetailsScreen> createState() => _PropertyDetailsScreenState();
}

class _PropertyDetailsScreenState extends State<PropertyDetailsScreen> {
  final _form = GlobalKey<FormState>();
  late final _api = widget.api ?? Api();
  late final _line1 = TextEditingController(text: widget.property.line1);
  late final _unit = TextEditingController(text: widget.property.unit ?? '');
  late final _postalCode = TextEditingController(
    text: widget.property.postalCode,
  );
  late final _bedrooms = TextEditingController(
    text: widget.property.bedrooms?.toString() ?? '',
  );
  late final _bathrooms = TextEditingController(
    text: widget.property.bathrooms?.toString() ?? '',
  );
  late final _areaSqft = TextEditingController(
    text: widget.property.areaSqft?.toString() ?? '',
  );
  late final _landlordName = TextEditingController(
    text: widget.property.landlordName ?? '',
  );
  late final _landlordEmail = TextEditingController(
    text: widget.property.landlordEmail ?? '',
  );
  late String _propertyType = widget.property.propertyType;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _line1.dispose();
    _unit.dispose();
    _postalCode.dispose();
    _bedrooms.dispose();
    _bathrooms.dispose();
    _areaSqft.dispose();
    _landlordName.dispose();
    _landlordEmail.dispose();
    super.dispose();
  }

  bool get _malaysia => widget.property.country == 'MY';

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

  String? _optionalNumber(String? value, int min, int max) {
    final raw = value?.trim() ?? '';
    if (raw.isEmpty) return null;
    final number = int.tryParse(raw);
    return number != null && number >= min && number <= max
        ? null
        : 'Enter $min to $max.';
  }

  int? _parsedOptionalInt(TextEditingController controller) {
    final raw = controller.text.trim();
    return raw.isEmpty ? null : int.parse(raw);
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

  Future<void> _save() async {
    FocusManager.instance.primaryFocus?.unfocus();
    if (!_form.currentState!.validate()) return;
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: Text(t.savePropertyChanges),
        content: Text(t.theseDetailsIdentifyThePropertyAndIts),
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
      final isPreLease = widget.property.terms.isEmpty;
      final landlordName = _landlordName.text.trim();
      final landlordEmail = _landlordEmail.text.trim().toLowerCase();
      await _api.updatePropertyDetails(widget.property.id, {
        'line1': _line1.text.trim(),
        'unit': _unit.text.trim().isEmpty ? null : _unit.text.trim(),
        'postalCode': _postalCode.text.trim(),
        'propertyType': _propertyType,
        'bedrooms': _parsedOptionalInt(_bedrooms),
        'bathrooms': _parsedOptionalInt(_bathrooms),
        'areaSqft': _parsedOptionalInt(_areaSqft),
        if (isPreLease) ...{
          'landlordName': landlordName.isEmpty ? null : landlordName,
          'landlordEmail': landlordEmail.isEmpty ? null : landlordEmail,
        },
      });
      if (mounted) Navigator.pop(context, true);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final canEdit = widget.property.canEditPropertyDetails;
    final text = Theme.of(context).textTheme;
    return PopScope<void>(
      canPop: !_busy,
      child: Scaffold(
        appBar: AppBar(title: Text(t.propertyDetails)),
        body: KiviloContent(
          maxWidth: 720,
          child: Form(
            key: _form,
            child: ListView(
              padding: kiviloScreenPadding,
              children: [
                Text(widget.property.address, style: text.titleLarge),
                const SizedBox(height: 6),
                Text(t.theAddressAndTypePrintedOnThe, style: text.bodySmall),
                const SizedBox(height: 20),
                if (!canEdit) ...[
                  KiviloNotice(
                    tone: KiviloTone.info,
                    child: Text(
                      widget.property.propertyDetailsLockedReason ??
                          'These property details are available to view but cannot be edited.',
                    ),
                  ),
                  const SizedBox(height: 20),
                ],
                TextFormField(
                  controller: _line1,
                  readOnly: !canEdit,
                  decoration: InputDecoration(labelText: t.newAddress),
                  validator: (value) => (value?.trim().isEmpty ?? true)
                      ? 'Enter the property address'
                      : null,
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _unit,
                  readOnly: !canEdit,
                  decoration: InputDecoration(labelText: t.unitOptional),
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _postalCode,
                  readOnly: !canEdit,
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
                  enabled: canEdit,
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
                const SizedBox(height: 24),
                Text(t.unitDetailsOptional, style: text.titleSmall),
                const SizedBox(height: 8),
                LayoutBuilder(
                  builder: (context, constraints) {
                    final textScale =
                        MediaQuery.textScalerOf(context).scale(14) / 14;
                    final beds = TextFormField(
                      controller: _bedrooms,
                      readOnly: !canEdit,
                      validator: (v) => _optionalNumber(v, 0, 20),
                      keyboardType: TextInputType.number,
                      decoration: InputDecoration(
                        labelText: t.bedsLabel,
                        errorMaxLines: 3,
                      ),
                    );
                    final baths = TextFormField(
                      controller: _bathrooms,
                      readOnly: !canEdit,
                      validator: (v) => _optionalNumber(v, 0, 20),
                      keyboardType: TextInputType.number,
                      decoration: InputDecoration(
                        labelText: t.bathsLabel,
                        errorMaxLines: 3,
                      ),
                    );
                    final sqft = TextFormField(
                      controller: _areaSqft,
                      readOnly: !canEdit,
                      validator: (v) => _optionalNumber(v, 100, 100000),
                      keyboardType: TextInputType.number,
                      decoration: InputDecoration(
                        labelText: t.sqftLabel,
                        errorMaxLines: 3,
                      ),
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
                if (widget.property.terms.isEmpty) ...[
                  const SizedBox(height: 20),
                  const KiviloSectionHeading(title: 'Landlord (optional)'),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _landlordName,
                    readOnly: !canEdit,
                    decoration: InputDecoration(labelText: t.newLandlordName),
                    validator: (value) {
                      final name = value?.trim() ?? '';
                      if (_landlordEmail.text.trim().isNotEmpty &&
                          name.isEmpty) {
                        return 'Enter the landlord name';
                      }
                      return null;
                    },
                  ),
                  const SizedBox(height: 16),
                  TextFormField(
                    controller: _landlordEmail,
                    readOnly: !canEdit,
                    decoration: InputDecoration(
                      labelText: t.landlordEmailOptional,
                      hintText: t.notProvided,
                    ),
                    keyboardType: TextInputType.emailAddress,
                    validator: (value) {
                      final raw = value?.trim() ?? '';
                      if (raw.isNotEmpty &&
                          !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')
                              .hasMatch(raw)) {
                        return 'Enter a valid email address';
                      }
                      return null;
                    },
                  ),
                  if (canEdit) ...[
                    const SizedBox(height: 6),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: TextButton.icon(
                        onPressed: _busy ? null : _chooseLandlordContact,
                        icon: const Icon(Icons.person_outline, size: 18),
                        label: Text(t.chooseFromYourContacts),
                      ),
                    ),
                  ],
                ],
                if (_error != null) ...[
                  const SizedBox(height: 16),
                  KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
                ],
                if (canEdit) ...[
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
  }
}
