import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../l10n/l10n.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/play_billing.dart';
import '../services/product_events.dart';
import '../services/store_billing.dart';
import '../ui/tenancy_period.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_theme.dart';
import 'billing_screen.dart';
import 'cea_compliance_screen.dart';

class RenewalScreen extends StatefulWidget {
  const RenewalScreen({
    super.key,
    required this.tenancyId,
    this.api,
    this.billing,
    this.agencyId,
    this.onOngoingRenewed,
  });
  final String tenancyId;
  final Api? api;
  final StoreBilling? billing;
  final String? agencyId;
  final VoidCallback? onOngoingRenewed;

  @override
  State<RenewalScreen> createState() => _RenewalScreenState();
}

class _RenewalScreenState extends State<RenewalScreen> {
  late final _api = widget.api ?? Api();
  final _form = GlobalKey<FormState>();
  final _rent = TextEditingController();
  final _deposit = TextEditingController();
  final _minorRepairCap = TextEditingController();
  DateTime? _start;
  DateTime? _end;
  DateTime? _earliestStart;
  bool _busy = false;
  bool _keepCollaborators = false;

  /// The last check-in's room names, which the next term's check-in starts with
  /// unless the agent unticks them or removes one.
  final _rooms = <String>[];
  bool _useRooms = true;
  String _mode = 'CHECK_IN';
  String _currency = 'SGD';
  bool _isSingapore = true;
  String? _error;
  bool _planLimitError = false;
  late String? _agencyId = widget.agencyId;
  late Future<Map<String, dynamic>> _future = _load();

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
          initialWorkspace: _agencyId ?? 'personal',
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

  Future<Map<String, dynamic>> _load() async {
    final data = await _api.renewal(widget.tenancyId);
    if (!mounted) return data;
    final tenancyAgencyId = (data['agencyId'] as String?)?.trim();
    if (tenancyAgencyId != null && tenancyAgencyId.isNotEmpty) {
      _agencyId = tenancyAgencyId;
    }
    _currency = currencyOf(data);
    final rawCountry = (data['country'] as String?)?.trim().toUpperCase();
    final country = (rawCountry == null || rawCountry.isEmpty) ? null : rawCountry;
    _isSingapore =
        country == 'SG' || (country == null && _currency.toUpperCase() == 'SGD');
    final previousEnd = DateTime.parse(data['endDate'] as String);
    _earliestStart = DateTime(
      previousEnd.year,
      previousEnd.month,
      previousEnd.day + 1,
    );
    _start = _earliestStart;
    _termYears = 2;
    _end = tenancyEndDate(_start!, _termYears);
    _rent.text = data['monthlyRent'] as String;
    _deposit.text = data['deposit'] as String;
    _minorRepairCap.text = (data['minorRepairCap'] as String?) ?? '';
    _rooms
      ..clear()
      ..addAll(((data['rooms'] as List<dynamic>?) ?? const []).cast<String>());
    return data;
  }

  @override
  void dispose() {
    _rent.dispose();
    _deposit.dispose();
    _minorRepairCap.dispose();
    super.dispose();
  }

  String _iso(DateTime date) =>
      '${date.year.toString().padLeft(4, '0')}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';

  int _termYears = 2;

  Future<void> _date(bool start) async {
    final selected = await pickTenancyDate(
      context,
      start ? _start! : _end!,
      earliest: _earliestStart,
    );
    if (selected != null && mounted) {
      setState(() {
        if (start) {
          _start = selected;
          if (_termYears > 0) _end = tenancyEndDate(selected, _termYears);
        } else {
          _termYears = 0;
          _end = selected;
        }
      });
    }
  }

  Future<void> _create() async {
    if (_busy) return;
    if (!_form.currentState!.validate()) return;
    if (!_end!.isAfter(_start!)) {
      setState(() => _error = t.newEndAfterStart);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
      _planLimitError = false;
    });
    try {
      final isOngoing = _mode == 'ONGOING';
      final id = await _api.createRenewal(widget.tenancyId, {
        if (isOngoing) 'mode': 'ONGOING',
        'startDate': _iso(_start!),
        'endDate': _iso(_end!),
        'preservesBlankAmounts': true,
        'monthlyRent': _rent.text.trim(),
        'deposit': _deposit.text.trim(),
        'minorRepairCap': _minorRepairCap.text.trim(),
        'keepCollaborators': _keepCollaborators,
        if (!isOngoing && _useRooms) 'rooms': _rooms,
      });
      if (!mounted) return;
      if (isOngoing) {
        widget.onOngoingRenewed?.call();
        if (_isSingapore) {
          await Navigator.of(context).pushReplacement<void, String?>(
            MaterialPageRoute(
              builder: (_) => CeaComplianceScreen(tenancyId: id, api: _api),
            ),
          );
          return;
        }
        if (mounted) Navigator.pop(context);
        return;
      }
      Navigator.pop(context, id);
    } catch (error) {
      if (mounted) {
        setState(() {
          _error = plainError(error);
          _planLimitError = isPlanLimitError(error);
        });
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _amount(
    TextEditingController controller,
    String label,
    String currency,
  ) => TextFormField(
    controller: controller,
    enabled: !_busy,
    decoration: InputDecoration(
      labelText: label,
      helperText: t.leaveBlankOrZeroIfNone,
    ),
    keyboardType: const TextInputType.numberWithOptions(decimal: true),
    validator: (value) {
      final trimmed = value?.trim() ?? '';
      if (trimmed.isEmpty) return null;
      return RegExp(r'^\d{1,8}(\.\d{1,2})?$').hasMatch(trimmed)
          ? null
          : 'Enter a valid $currency amount';
    },
  );

  @override
  Widget build(BuildContext context) => ProductScreen(
    screen: ProductScreenName.renewal,
    child: Scaffold(
      appBar: AppBar(title: Text(t.renewTenancy)),
      body: KiviloContent(
        maxWidth: 720,
        child: FutureBuilder<Map<String, dynamic>>(
          future: _future,
          builder: (context, snapshot) {
            if (snapshot.hasError) {
              return KiviloMessage(
                icon: Icons.cloud_off_outlined,
                title: t.couldNotOpenThisRenewal,
                body: plainError(snapshot.error!),
                actionLabel: 'Try again',
                onAction: () => setState(() {
                  _future = _load();
                }),
              );
            }
            if (!snapshot.hasData) {
              return const Center(child: CircularProgressIndicator());
            }
            final data = snapshot.data!;
            final collaborators =
                (data['collaborators'] as List<dynamic>? ?? const [])
                    .cast<Map<String, dynamic>>();
            final currency = currencyOf(data);
            final rawCountry = (data['country'] as String?)?.trim().toUpperCase();
            final country = (rawCountry == null || rawCountry.isEmpty)
                ? null
                : rawCountry;
            final isSingapore =
                country == 'SG' ||
                (country == null && currency.toUpperCase() == 'SGD');
            return Form(
              key: _form,
              child: ListView(
                padding: kiviloScreenPadding,
                children: [
                  Text(
                    data['property'] as String,
                    style: Theme.of(context).textTheme.headlineMedium,
                  ),
                  const SizedBox(height: 6),
                  Text(t.sameParties('${data['tenant']}')),
                  const SizedBox(height: 12),
                  _RenewalModeSelector(
                    mode: _mode,
                    isSingapore: isSingapore,
                    enabled: !_busy,
                    onChanged: (next) => setState(() => _mode = next),
                  ),
                  const SizedBox(height: 12),
                  TenancyLengthPicker(
                    years: _termYears,
                    onChanged: _busy ? null : (years) => setState(() {
                      _termYears = years;
                      if (years > 0) _end = tenancyEndDate(_start!, years);
                    }),
                  ),
                  const SizedBox(height: 10),
                  KiviloButtonRow(
                    spacing: 10,
                    children: [
                      OutlinedButton.icon(
                        icon: const Icon(Icons.calendar_today_outlined, size: 16),
                        onPressed: _busy ? null : () => _date(true),
                        label: Text(
                          t.startsOn(_iso(_start!)),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      OutlinedButton.icon(
                        icon: const Icon(Icons.calendar_today_outlined, size: 16),
                        onPressed: _busy ? null : () => _date(false),
                        label: Text(
                          t.endsOn(_iso(_end!)),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  _amount(_rent, t.newMonthlyRent(currency), currency),
                  const SizedBox(height: 12),
                  _amount(_deposit, t.newDeposit(currency), currency),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _minorRepairCap,
                    enabled: !_busy,
                    decoration: InputDecoration(
                      labelText: '${t.minorRepairCap} ($currency)',
                      helperText: t.minorRepairCapHelper,
                    ),
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    validator: (value) {
                      final trimmed = value?.trim() ?? '';
                      if (trimmed.isEmpty) return null;
                      return RegExp(r'^\d{1,8}(\.\d{1,2})?$').hasMatch(trimmed)
                          ? null
                          : t.minorRepairCapInvalid;
                    },
                  ),
                  const SizedBox(height: 14),
                  Text(
                    _mode == 'ONGOING'
                        ? (isSingapore
                              ? 'Keeps your existing condition report and creates the renewed tenancy ready for CEA forms.'
                              : 'Keeps your existing condition report and tracks the renewed lease.')
                        : t.renewalConfirm,
                  ),
                  AnimatedSize(
                    duration: MediaQuery.disableAnimationsOf(context)
                        ? Duration.zero
                        : const Duration(milliseconds: 200),
                    curve: Curves.easeOutCubic,
                    alignment: Alignment.topCenter,
                    child: _mode == 'CHECK_IN' && _rooms.isNotEmpty
                        ? Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              const SizedBox(height: 16),
                              CheckboxListTile(
                                contentPadding: EdgeInsets.zero,
                                value: _useRooms,
                                onChanged: _busy
                                    ? null
                                    : (value) =>
                                          setState(() => _useRooms = value!),
                                controlAffinity:
                                    ListTileControlAffinity.leading,
                                title: Text(t.startWithTheRoomsFromTheLast),
                                subtitle: Text(t.namesOnlyTheNewCheckInRecords),
                              ),
                              if (_useRooms)
                                Wrap(
                                  spacing: 8,
                                  runSpacing: 8,
                                  children: [
                                    for (final (index, name) in _rooms.indexed)
                                      InputChip(
                                        label: Text(name),
                                        deleteIcon: const Icon(
                                          Icons.close,
                                          size: 18,
                                        ),
                                        onDeleted: _busy
                                            ? null
                                            : () => setState(
                                                () => _rooms.removeAt(index),
                                              ),
                                      ),
                                  ],
                                ),
                            ],
                          )
                        : const SizedBox.shrink(),
                  ),
                  if (collaborators.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      value: _keepCollaborators,
                      onChanged: _busy
                          ? null
                          : (value) =>
                                setState(() => _keepCollaborators = value!),
                      controlAffinity: ListTileControlAffinity.leading,
                      title: Text(
                        t.keepSharingRenewal(
                          collaborators
                              .map((person) => person['name'] as String)
                              .join(t.listSeparator),
                        ),
                      ),
                      subtitle: Text(t.renewalPrivate),
                    ),
                  ],
                  if (_error != null) ...[
                    const SizedBox(height: 16),
                    KiviloNotice(
                      tone: KiviloTone.error,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text(
                            _error!,
                            style: TextStyle(color: context.kivilo.red),
                          ),
                          if (_planLimitError && _billing != null) ...[
                            const SizedBox(height: 12),
                            FilledButton(
                              onPressed: _busy ? null : _openUpgrade,
                              child: Text(t.upgradeToPro),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: _busy ? null : _create,
                    child: Text(
                      _busy
                          ? t.creating
                          : _mode == 'ONGOING'
                          ? (isSingapore
                                ? 'Renew lease & open CEA forms'
                                : 'Renew lease')
                          : t.createRenewal,
                    ),
                  ),
                ],
              ),
            );
          },
        ),
      ),
    ),
  );
}

class _RenewalModeSelector extends StatelessWidget {
  const _RenewalModeSelector({
    required this.mode,
    required this.isSingapore,
    required this.enabled,
    required this.onChanged,
  });

  final String mode;
  final bool isSingapore;
  final bool enabled;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        KiviloSegmentedControl<String>(
          value: mode,
          options: [
            KiviloSegmentOption(
              value: 'ONGOING',
              label: isSingapore ? 'Lease & CEA forms' : 'Renew lease only',
            ),
            const KiviloSegmentOption(
              value: 'CHECK_IN',
              label: 'New check-in',
            ),
          ],
          onChanged: enabled
              ? (value) {
                  if (value != null) {
                    HapticFeedback.selectionClick();
                    onChanged(value);
                  }
                }
              : null,
        ),
        const SizedBox(height: 6),
        Text(
          mode == 'ONGOING'
              ? (isSingapore
                    ? 'Keeps existing condition report and opens CEA forms.'
                    : 'Keeps existing condition report and tracks the renewed lease.')
              : 'Starts a fresh room-by-room check-in for the new term.',
          style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
        ),
      ],
    );
  }
}
