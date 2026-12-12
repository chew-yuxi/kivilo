import 'dart:async';

import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../models/agency.dart';
import '../models/property_work.dart';
import '../services/api.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';
import 'contact_picker_screen.dart';

enum _PropertyStep { team, address, details, goal }

enum NewPropertyGoal {
  marketing,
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
  });

  final Api? api;
  final AgencySummary? initialAgency;
  final List<AgencySummary> agencies;
  final String country;
  final NewPropertyGoal initialGoal;

  @override
  State<NewPropertyScreen> createState() => _NewPropertyScreenState();
}

class _NewPropertyScreenState extends State<NewPropertyScreen> {
  late final _api = widget.api ?? Api();
  final _formKey = GlobalKey<FormState>();
  List<_PropertyStep> get _steps => widget.agencies.isEmpty
      ? const [_PropertyStep.address, _PropertyStep.details, _PropertyStep.goal]
      : _PropertyStep.values;
  late _PropertyStep _step = _steps.first;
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
  late NewPropertyGoal _goal = widget.initialGoal;
  String _propertyType = 'PRIVATE_NON_LANDED';
  bool _typeSuggested = false;
  List<AddressMatch> _matches = const [];
  bool _searching = false;
  bool _saving = false;
  String? _error;
  Timer? _debounce;

  @override
  void dispose() {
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
    if (widget.country != 'SG') return;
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
        final results = await _api.searchAddresses(query);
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
        _propertyType = match.suggestedPropertyType!;
        _typeSuggested = true;
      }
      if (match.suggestedBedrooms != null && _bedrooms.text.isEmpty) {
        _bedrooms.text = match.suggestedBedrooms.toString();
      }
      if (match.suggestedBathrooms != null && _bathrooms.text.isEmpty) {
        _bathrooms.text = match.suggestedBathrooms.toString();
      }
    });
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
        country: widget.country,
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
          country: widget.country,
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

  void _next() {
    if (_saving || !_formKey.currentState!.validate()) return;
    if (_step == _PropertyStep.goal) {
      _submit();
    } else {
      _moveTo(_steps[_steps.indexOf(_step) + 1]);
    }
  }

  void _back() {
    if (_saving) return;
    if (_step == _steps.first) {
      Navigator.of(context).maybePop();
    } else {
      _moveTo(_steps[_steps.indexOf(_step) - 1]);
    }
  }

  String? _postalError(String? value) {
    final postal = value?.trim() ?? '';
    if (widget.country == 'MY') {
      return RegExp(r'^\d{5}$').hasMatch(postal)
          ? null
          : 'Enter the 5-digit postcode.';
    }
    return postal.length >= 4 && postal.length <= 16
        ? null
        : 'Enter the postal code.';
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
    NewPropertyGoal.marketing => 'Create & open Marketing',
    NewPropertyGoal.ongoingTenancy => 'Create & add tenancy',
    NewPropertyGoal.checkIn => 'Create & start check-in',
    NewPropertyGoal.checkOut => 'Create & start check-out',
    NewPropertyGoal.propertyOnly => 'Create property',
  };

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final types = <(String, String)>[
      ('PRIVATE_NON_LANDED', 'Condo'),
      if (widget.country == 'SG') ('HDB', 'HDB'),
      ('LANDED', 'Landed'),
      ('COMMERCIAL', 'Commercial'),
    ];
    return PopScope<NewPropertyResult>(
      canPop: _step == _steps.first && !_saving,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && !_saving && _step != _steps.first) _back();
      },
      child: Scaffold(
        appBar: AppBar(
          leading: BackButton(onPressed: _saving ? null : _back),
          title: const Text('New property'),
        ),
        bottomNavigationBar: AnimatedPadding(
          duration: const Duration(milliseconds: 120),
          padding: EdgeInsets.only(
            bottom: MediaQuery.viewInsetsOf(context).bottom,
          ),
          child: Material(
            color: BottomNavigationBarTheme.of(context).backgroundColor,
            elevation: BottomNavigationBarTheme.of(context).elevation ?? 8,
            child: KiviloActionFooter(
              child: FilledButton(
                onPressed: _saving ? null : _next,
                child: Text(
                  _step != _PropertyStep.goal
                      ? 'Next'
                      : (_saving ? 'Saving…' : _submitLabel),
                ),
              ),
            ),
          ),
        ),
        body: KiviloContent(
          maxWidth: 720,
          child: Form(
            key: _formKey,
            child: ListView(
              key: ValueKey(_step),
              padding: kiviloScreenPadding,
              children: [
                Text(
                  'Step ${_steps.indexOf(_step) + 1} of ${_steps.length}',
                  style: text.bodySmall,
                ),
                const SizedBox(height: 8),
                if (_step == _PropertyStep.team) ...[
                  KiviloSectionHeading(title: t.newWhoOwns),
                  const SizedBox(height: 12),
                  Card(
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
                            const Divider(height: 1),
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
                if (_step == _PropertyStep.address) ...[
                  const KiviloSectionHeading(title: 'Address'),
                  if (widget.country == 'SG') ...[
                    const SizedBox(height: 8),
                    TextField(
                      controller: _search,
                      onChanged: _onSearchChanged,
                      decoration: InputDecoration(
                        labelText: 'Search address or postal code',
                        hintText: 'e.g. 8 Scotts Road or 228238',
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
                  ],
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _line1,
                    maxLength: 160,
                    validator: (value) => (value?.trim().length ?? 0) < 3
                        ? 'Enter the street address.'
                        : null,
                    textCapitalization: TextCapitalization.words,
                    decoration: const InputDecoration(
                      labelText: 'Street address',
                      counterText: '',
                      hintText: '12 Marina Way',
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _unit,
                          decoration: const InputDecoration(
                            labelText: 'Unit (optional)',
                            hintText: '#16-06',
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextFormField(
                          controller: _postal,
                          validator: _postalError,
                          keyboardType: TextInputType.number,
                          decoration: InputDecoration(
                            labelText: widget.country == 'MY'
                                ? 'Postcode'
                                : 'Postal code',
                            hintText: widget.country == 'MY'
                                ? '50450'
                                : '228238',
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
                if (_step == _PropertyStep.details) ...[
                  const KiviloSectionHeading(title: 'Property details'),
                  const SizedBox(height: kiviloHeadingGap),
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
                      style: text.bodySmall?.copyWith(
                        color: context.kivilo.inkSecondary,
                      ),
                    ),
                  ],
                  const SizedBox(height: kiviloSectionGap),
                  Text(t.unitDetailsOptional, style: text.titleSmall),
                  const SizedBox(height: kiviloHeadingGap),
                  LayoutBuilder(
                    builder: (context, constraints) {
                      final textScale =
                          MediaQuery.textScalerOf(context).scale(14) / 14;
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
                    style: text.bodySmall?.copyWith(
                      color: context.kivilo.inkSecondary,
                    ),
                  ),
                  const SizedBox(height: kiviloHeadingGap),
                  TextFormField(
                    controller: _landlordName,
                    decoration: InputDecoration(
                      labelText: t.newLandlordName,
                    ),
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
                    decoration: InputDecoration(
                      labelText: t.newLandlordEmail,
                    ),
                    validator: _optionalEmail,
                  ),
                  const SizedBox(height: kiviloButtonGap),
                  TextButton.icon(
                    onPressed: _saving ? null : _chooseLandlordContact,
                    icon: const Icon(Icons.person_outline, size: 18),
                    label: Text(t.chooseFromYourContacts),
                  ),
                ],
                if (_step == _PropertyStep.goal) ...[
                  const KiviloSectionHeading(
                    title: 'What would you like to do next?',
                  ),
                  const SizedBox(height: 8),
                  _GoalCard(
                    icon: Icons.photo_camera_outlined,
                    title: 'Marketing & listing',
                    subtitle: 'Prepare photos and share the listing.',
                    selected: _goal == NewPropertyGoal.marketing,
                    onTap: _saving
                        ? null
                        : () =>
                              setState(() => _goal = NewPropertyGoal.marketing),
                  ),
                  const SizedBox(height: 8),
                  _GoalCard(
                    icon: Icons.key_outlined,
                    title: 'Ongoing tenancy',
                    subtitle: 'Track repairs, documents, and renewals without a handover report first.',
                    selected: _goal == NewPropertyGoal.ongoingTenancy,
                    onTap: _saving
                        ? null
                        : () => setState(
                            () => _goal = NewPropertyGoal.ongoingTenancy,
                          ),
                  ),
                  const SizedBox(height: 8),
                  _GoalCard(
                    icon: Icons.description_outlined,
                    title: 'Check-in report',
                    subtitle: 'Record the condition of each room at handover.',
                    selected: _goal == NewPropertyGoal.checkIn,
                    onTap: _saving
                        ? null
                        : () => setState(() => _goal = NewPropertyGoal.checkIn),
                  ),
                  const SizedBox(height: 8),
                  _GoalCard(
                    icon: Icons.compare_arrows_outlined,
                    title: 'Check-out report',
                    subtitle: 'Walk through the unit and record end-of-lease issues.',
                    selected: _goal == NewPropertyGoal.checkOut,
                    onTap: _saving
                        ? null
                        : () =>
                              setState(() => _goal = NewPropertyGoal.checkOut),
                  ),
                  const SizedBox(height: 8),
                  _GoalCard(
                    icon: Icons.apartment_rounded,
                    title: 'Property record only',
                    subtitle: 'Save the address and decide what to do next.',
                    selected: _goal == NewPropertyGoal.propertyOnly,
                    onTap: _saving
                        ? null
                        : () => setState(
                            () => _goal = NewPropertyGoal.propertyOnly,
                          ),
                  ),
                ],
                if (_error != null) ...[
                  const SizedBox(height: 16),
                  KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
                ],
              ],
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
      color: selected ? kivilo.roseBlush : kivilo.surfaceRaised,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(
          color: selected ? kivilo.accent : kivilo.hairline,
          width: selected ? 1.5 : 1,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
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
