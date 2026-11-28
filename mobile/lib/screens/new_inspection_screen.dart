import 'package:flutter/material.dart';

import '../services/api.dart';
import '../models/agency.dart';
import '../services/product_events.dart';
import '../ui/kivilo_components.dart';
import '../ui/tenancy_period.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';

class NewInspectionScreen extends StatefulWidget {
  const NewInspectionScreen({super.key, this.api, this.initialAgency});
  final AgencySummary? initialAgency;
  final Api? api;

  @override
  State<NewInspectionScreen> createState() => _NewInspectionScreenState();
}

class _NewInspectionScreenState extends State<NewInspectionScreen> {
  final _form = GlobalKey<FormState>();
  late final _api = widget.api ?? Api();
  late AgencySummary? _agency = widget.initialAgency;
  final _fields = <String, TextEditingController>{
    for (final name in [
      'line1',
      'unit',
      'postalCode',
      'landlordName',
      'landlordEmail',
      'tenantName',
      'tenantEmail',
      'monthlyRent',
      'deposit',
    ])
      name: TextEditingController(),
  };
  String _propertyType = 'PRIVATE_NON_LANDED';
  String? _furnishingLevel;
  DateTime _startDate = DateTime.now();
  int _termYears = 2;
  late DateTime _endDate = tenancyEndDate(_startDate, _termYears);
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    for (final controller in _fields.values) {
      controller.dispose();
    }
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
      });
    }
  }

  Future<void> _chooseWorkspace() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final index = await _api.agencies();
      if (!mounted) return;
      final selection = await showKiviloDrawer<String>(
        context: context,
        builder: (context) => KiviloDrawer(
          title: const Text('Who owns this work?'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                title: const Text('Personal'),
                subtitle: const Text(
                  'Private to you until you add collaborators',
                ),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.pop(context, 'personal'),
              ),
              for (final agency in index.agencies)
                ListTile(
                  title: Text(agency.name),
                  subtitle: const Text(
                    'Assigned agents and team owners and managers can access this work',
                  ),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.pop(context, agency.id),
                ),
              if (index.agencies.isEmpty)
                const Text('Create or join a team in Account → Team.'),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel'),
            ),
          ],
        ),
      );
      if (selection != null && mounted) {
        setState(
          () => _agency = selection == 'personal'
              ? null
              : index.agencies.firstWhere((agency) => agency.id == selection),
        );
      }
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _create() async {
    FocusManager.instance.primaryFocus?.unfocus();
    if (!_form.currentState!.validate()) return;
    if (_furnishingLevel == null) {
      setState(
        () => _error = 'Choose the property furnishing level.',
      );
      return;
    }
    if (!_endDate.isAfter(_startDate)) {
      setState(() => _error = 'The tenancy must end after it starts.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      String value(String key) => _fields[key]!.text.trim();
      final id = await _api.createInspection({
        'agencyId': ?_agency?.id,
        'line1': value('line1'),
        'unit': value('unit').isEmpty ? null : value('unit'),
        'postalCode': value('postalCode'),
        'propertyType': _propertyType,
        'furnishingLevel': _furnishingLevel,
        'landlordName': value('landlordName'),
        'landlordEmail': value('landlordEmail').isEmpty
            ? null
            : value('landlordEmail'),
        'tenantName': value('tenantName'),
        'tenantEmail': value('tenantEmail').isEmpty
            ? null
            : value('tenantEmail'),
        'startDate': _iso(_startDate),
        'endDate': _iso(_endDate),
        'monthlyRent': value('monthlyRent').isEmpty
            ? '0'
            : value('monthlyRent'),
        'deposit': value('deposit').isEmpty ? '0' : value('deposit'),
      });
      if (mounted) Navigator.pop(context, id);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _textField(
    String key,
    String label, {
    bool required = false,
    TextInputType? keyboardType,
  }) => TextFormField(
    controller: _fields[key],
    decoration: InputDecoration(
      labelText: '$label (${required ? 'required' : 'optional'})',
    ),
    keyboardType: keyboardType,
    onTapOutside: (_) => FocusManager.instance.primaryFocus?.unfocus(),
    validator: (value) {
      final text = value?.trim() ?? '';
      if (required && text.isEmpty) return '$label is required';
      if (text.isNotEmpty &&
          keyboardType == TextInputType.emailAddress &&
          !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(text)) {
        return 'Enter a valid email address';
      }
      if (text.isNotEmpty &&
          (key == 'monthlyRent' || key == 'deposit') &&
          !RegExp(r'^\d{1,8}(\.\d{1,2})?$').hasMatch(text)) {
        return 'Enter a valid SGD amount with up to 2 decimals';
      }
      return null;
    },
  );

  @override
  Widget build(BuildContext context) => ProductScreen(
    screen: ProductScreenName.newInspection,
    child: Scaffold(
    appBar: AppBar(title: const Text('New check-in')),
    body: KiviloContent(maxWidth: 720, child: Form(
      key: _form,
      child: ListView(
        padding: kiviloScreenPadding,
        children: [
          Text(
            'Start with the essentials',
            style: Theme.of(context).textTheme.headlineMedium,
          ),
          const SizedBox(height: 6),
          Text(
            'Set up the property and tenancy. You can add rooms after this.',
            style: Theme.of(context).textTheme.bodyMedium,
          ),
          const SizedBox(height: 20),
          OutlinedButton(
            onPressed: _busy ? null : _chooseWorkspace,
            child: Text('Team: ${_agency?.name ?? 'Personal'}'),
          ),
          const SizedBox(height: 8),
          Text(
            _agency == null
                ? 'Private to you until you share it.'
                : 'You are the responsible agent. Assigned colleagues can work with you; owners and managers oversee all team properties.',
          ),
          const SizedBox(height: kiviloSectionGap),
          const KiviloSectionHeading(
            title: 'Property',
            subtitle: 'Where the handover takes place',
          ),
          const SizedBox(height: kiviloHeadingGap),
          _textField('line1', 'Address', required: true),
          const SizedBox(height: 12),
          _textField('unit', 'Unit'),
          const SizedBox(height: 12),
          _textField(
            'postalCode',
            'Postal code',
            required: true,
            keyboardType: TextInputType.number,
          ),
          const SizedBox(height: 12),
          KiviloSelectField<String>(
            label: 'Property type (required)',
            sheetTitle: 'Choose a property type',
            value: _propertyType,
            options: const [
              KiviloSelectOption(
                value: 'PRIVATE_NON_LANDED',
                label: 'Private, non-landed',
                description: 'Condominium or private apartment',
                icon: Icons.apartment_rounded,
              ),
              KiviloSelectOption(
                value: 'HDB',
                label: 'HDB',
                description: 'Public housing flat',
                icon: Icons.location_city_rounded,
              ),
              KiviloSelectOption(
                value: 'LANDED',
                label: 'Landed',
                description: 'Terrace, semi-detached or detached home',
                icon: Icons.home_rounded,
              ),
              KiviloSelectOption(
                value: 'COMMERCIAL',
                label: 'Commercial',
                description: 'Office, retail or other business premises',
                icon: Icons.store_rounded,
              ),
            ],
            onChanged: (value) => setState(() => _propertyType = value),
          ),
          const SizedBox(height: 20),
          Text(
            'Furnishing (required)',
            style: Theme.of(context).textTheme.bodySmall,
          ),
          const SizedBox(height: 4),
          Text(
            'Rooms start with editable inventory rows suited to this furnishing level.',
            style: Theme.of(context).textTheme.bodyMedium,
          ),
          RadioGroup<String>(
            groupValue: _furnishingLevel,
            onChanged: (value) => setState(() {
              _furnishingLevel = value;
              _error = null;
            }),
            child: const Column(
              children: [
                RadioListTile<String>(
                  value: 'FULLY_FURNISHED',
                  title: Text('Fully furnished'),
                  contentPadding: EdgeInsets.zero,
                ),
                RadioListTile<String>(
                  value: 'PARTIALLY_FURNISHED',
                  title: Text('Partially furnished'),
                  contentPadding: EdgeInsets.zero,
                ),
                RadioListTile<String>(
                  value: 'UNFURNISHED',
                  title: Text('Unfurnished'),
                  contentPadding: EdgeInsets.zero,
                ),
              ],
            ),
          ),
          const SizedBox(height: 32),
          const Divider(),
          const SizedBox(height: kiviloSectionGap),
          const KiviloSectionHeading(
            title: 'People',
            subtitle: 'The landlord and tenant on the report',
          ),
          const SizedBox(height: kiviloHeadingGap),
          _textField('landlordName', 'Landlord name', required: true),
          const SizedBox(height: 12),
          _textField(
            'landlordEmail',
            'Landlord email',
            keyboardType: TextInputType.emailAddress,
          ),
          const SizedBox(height: 12),
          _textField('tenantName', 'Tenant name', required: true),
          const SizedBox(height: 12),
          _textField(
            'tenantEmail',
            'Tenant email',
            keyboardType: TextInputType.emailAddress,
          ),
          const SizedBox(height: 32),
          const Divider(),
          const SizedBox(height: kiviloSectionGap),
          const KiviloSectionHeading(
            title: 'Tenancy',
            subtitle: 'Dates and agreed amounts',
          ),
          const SizedBox(height: kiviloHeadingGap),
          TenancyLengthPicker(
            years: _termYears,
            onChanged: _busy ? null : (years) => setState(() {
              _termYears = years;
              if (years > 0) _endDate = tenancyEndDate(_startDate, years);
            }),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: _dateCard(
                  'Starts (required)',
                  _startDate,
                  () => _pickDate(true),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: _dateCard(
                  'Ends (required)',
                  _endDate,
                  () => _pickDate(false),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          _textField(
            'monthlyRent',
            'Monthly rent (SGD)',
            keyboardType: TextInputType.number,
          ),
          const SizedBox(height: 12),
          _textField(
            'deposit',
            'Deposit (SGD)',
            keyboardType: TextInputType.number,
          ),
          const SizedBox(height: 20),
          if (_error != null)
            KiviloNotice(
              tone: KiviloTone.error,
              child: Text(
                _error!,
                style: const TextStyle(color: KiviloColors.red),
              ),
            ),
        ],
      ),
    )),
    bottomNavigationBar: KiviloContent(maxWidth: 720, child: AnimatedPadding(
      duration: const Duration(milliseconds: 150),
      curve: Curves.easeOut,
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
          child: FilledButton(
            onPressed: _busy ? null : _create,
            child: Text(_busy ? 'Creating…' : 'Create check-in'),
          ),
        ),
      ),
    )),
  ),
  );

  Widget _dateCard(String label, DateTime date, VoidCallback onTap) => Card(
    child: InkWell(
      borderRadius: BorderRadius.circular(16),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: Theme.of(context).textTheme.bodySmall),
            const SizedBox(height: 6),
            Row(
              children: [
                Expanded(
                  child: Text(
                    _iso(date),
                    style: const TextStyle(
                      color: KiviloColors.ink,
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                const Icon(
                  Icons.calendar_today_outlined,
                  size: 17,
                  color: KiviloColors.muted,
                ),
              ],
            ),
          ],
        ),
      ),
    ),
  );
}
