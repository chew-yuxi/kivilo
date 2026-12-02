import 'dart:async';

import 'package:flutter/material.dart';

import '../models/agency.dart';
import '../models/property_work.dart';
import '../services/api.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';

class NewPropertyResult {
  const NewPropertyResult({
    required this.propertyId,
    required this.address,
    required this.openStudio,
  });

  final String propertyId;
  final String address;
  final bool openStudio;
}

class NewPropertyScreen extends StatefulWidget {
  const NewPropertyScreen({
    super.key,
    this.api,
    this.initialAgency,
    this.agencies = const [],
    this.country = 'SG',
  });

  final Api? api;
  final AgencySummary? initialAgency;
  final List<AgencySummary> agencies;
  final String country;

  @override
  State<NewPropertyScreen> createState() => _NewPropertyScreenState();
}

class _NewPropertyScreenState extends State<NewPropertyScreen> {
  late final _api = widget.api ?? Api();
  final _search = TextEditingController();
  final _line1 = TextEditingController();
  final _unit = TextEditingController();
  final _postal = TextEditingController();
  final _bedrooms = TextEditingController();
  final _bathrooms = TextEditingController();
  final _areaSqft = TextEditingController();

  late String? _agencyId = widget.initialAgency?.id;
  String _propertyType = 'PRIVATE_NON_LANDED';
  String? _detectedHint;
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
    super.dispose();
  }

  void _onSearchChanged(String raw) {
    _debounce?.cancel();
    if (widget.country != 'SG') return;
    final query = raw.trim();
    if (query.length < 3) {
      setState(() => _matches = const []);
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 280), () async {
      if (!mounted) return;
      setState(() => _searching = true);
      try {
        final results = await _api.searchAddresses(query);
        if (mounted) setState(() => _matches = results);
      } catch (_) {
        if (mounted) setState(() => _matches = const []);
      } finally {
        if (mounted) setState(() => _searching = false);
      }
    });
  }

  void _selectAddress(AddressMatch match) {
    setState(() {
      _line1.text = match.line1;
      _postal.text = match.postalCode;
      _search.text = match.line1;
      _matches = const [];
      if (match.suggestedPropertyType != null) {
        _propertyType = match.suggestedPropertyType!;
        _detectedHint = match.suggestedSubType ?? match.suggestionReason;
      }
      if (match.suggestedBedrooms != null && _bedrooms.text.isEmpty) {
        _bedrooms.text = match.suggestedBedrooms.toString();
      }
      if (match.suggestedBathrooms != null && _bathrooms.text.isEmpty) {
        _bathrooms.text = match.suggestedBathrooms.toString();
      }
    });
  }

  Future<void> _submit({required bool openStudio}) async {
    final line1 = _line1.text.trim();
    final postal = _postal.text.trim();
    if (line1.length < 3) {
      setState(() => _error = 'Enter the street address.');
      return;
    }
    if (postal.length < 4) {
      setState(
        () => _error = widget.country == 'MY'
            ? 'Enter the 5-digit postcode.'
            : 'Enter the 6-digit postal code.',
      );
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final result = await _api.createProperty(
        line1: line1,
        unit: _unit.text.trim().isEmpty ? null : _unit.text.trim(),
        postalCode: postal,
        propertyType: _propertyType,
        country: widget.country,
        agencyId: _agencyId,
        bedrooms: int.tryParse(_bedrooms.text.trim()),
        bathrooms: int.tryParse(_bathrooms.text.trim()),
        areaSqft: int.tryParse(_areaSqft.text.trim()),
      );
      if (!mounted) return;
      Navigator.of(context).pop(
        NewPropertyResult(
          propertyId: result['id'] as String,
          address: result['address'] as String? ?? line1,
          openStudio: openStudio,
        ),
      );
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final types = <(String, String)>[
      ('PRIVATE_NON_LANDED', 'Condo'),
      if (widget.country == 'SG') ('HDB', 'HDB'),
      ('LANDED', 'Landed'),
      ('COMMERCIAL', 'Commercial'),
    ];
    return Scaffold(
      appBar: AppBar(title: const Text('New property')),
      bottomNavigationBar: AnimatedPadding(
        duration: const Duration(milliseconds: 120),
        padding: EdgeInsets.only(
          bottom: MediaQuery.viewInsetsOf(context).bottom,
        ),
        child: Material(
          color: BottomNavigationBarTheme.of(context).backgroundColor,
          elevation: BottomNavigationBarTheme.of(context).elevation ?? 8,
          child: KiviloActionFooter(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                FilledButton.icon(
                  onPressed: _saving
                      ? null
                      : () => _submit(openStudio: true),
                  icon: const Icon(Icons.photo_camera_outlined, size: 18),
                  label: Text(
                    _saving ? 'Saving...' : 'Create & open Studio',
                  ),
                ),
                const SizedBox(height: 8),
                OutlinedButton(
                  onPressed: _saving
                      ? null
                      : () => _submit(openStudio: false),
                  child: const Text('Save property'),
                ),
              ],
            ),
          ),
        ),
      ),
      body: KiviloContent(
        maxWidth: 720,
        child: ListView(
          padding: kiviloScreenPadding,
          children: [
            Text(
              'Add the address once. Shoot or stage listing photos, blast tracked links to portals, or start a check-in later.',
              style: text.bodyMedium,
            ),
            if (widget.agencies.isNotEmpty) ...[
              const SizedBox(height: 16),
              const KiviloSectionHeading(title: 'Workspace'),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  ChoiceChip(
                    label: const Text('Personal'),
                    selected: _agencyId == null,
                    showCheckmark: true,
                    onSelected: (_) => setState(() => _agencyId = null),
                  ),
                  for (final agency in widget.agencies)
                    ChoiceChip(
                      label: Text(agency.name),
                      selected: _agencyId == agency.id,
                      showCheckmark: true,
                      onSelected: (_) => setState(() => _agencyId = agency.id),
                    ),
                ],
              ),
            ],
            if (widget.country == 'SG') ...[
              const SizedBox(height: 16),
              TextField(
                controller: _search,
                onChanged: _onSearchChanged,
                decoration: InputDecoration(
                  labelText: 'Search Singapore address or postal code',
                  hintText: 'e.g. 8 Scotts Road or 228238',
                  suffixIcon: _searching
                      ? const Padding(
                          padding: EdgeInsets.all(12),
                          child: SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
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
                      for (var i = 0; i < _matches.length && i < 5; i++) ...[
                        if (i > 0) const Divider(height: 1),
                        ListTile(
                          dense: true,
                          title: Text(_matches[i].line1),
                          subtitle: Text(
                            [
                              _matches[i].postalCode,
                              ?_matches[i].suggestedSubType,
                            ].join(' · '),
                          ),
                          onTap: () => _selectAddress(_matches[i]),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ],
            const SizedBox(height: 16),
            TextField(
              controller: _line1,
              textCapitalization: TextCapitalization.words,
              decoration: const InputDecoration(
                labelText: 'Street address',
                hintText: '8 Scotts Road',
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
                  child: TextField(
                    controller: _postal,
                    keyboardType: TextInputType.number,
                    decoration: InputDecoration(
                      labelText: widget.country == 'MY'
                          ? 'Postcode'
                          : 'Postal code',
                      hintText: widget.country == 'MY' ? '50450' : '228238',
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            const KiviloSectionHeading(title: 'Property type'),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final (value, label) in types)
                  ChoiceChip(
                    label: Text(label),
                    selected: _propertyType == value,
                    showCheckmark: true,
                    onSelected: (_) => setState(() => _propertyType = value),
                  ),
              ],
            ),
            if (_detectedHint != null) ...[
              const SizedBox(height: 6),
              Text(
                'Suggested: $_detectedHint (tap any type to change)',
                style: text.bodySmall?.copyWith(color: KiviloColors.pinkDark),
              ),
            ],
            const SizedBox(height: 16),
            const KiviloSectionHeading(title: 'Details (optional)'),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _bedrooms,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'Beds'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextField(
                    controller: _bathrooms,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'Baths'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextField(
                    controller: _areaSqft,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'Sqft'),
                  ),
                ),
              ],
            ),
            if (_error != null) ...[
              const SizedBox(height: 16),
              KiviloNotice(
                tone: KiviloTone.error,
                child: Text(_error!),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
