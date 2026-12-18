import 'package:flutter/foundation.dart' show ValueListenable;
import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../models/renewal.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/play_billing.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_routes.dart';
import '../ui/kivilo_theme.dart';
import 'inspection_screen.dart';
import 'renewal_screen.dart';

class RenewalReminders extends StatefulWidget {
  const RenewalReminders({
    super.key,
    this.onRenewed,
    this.api,
    this.agencyId,
    this.personal = false,
    this.refreshTrigger,
  });
  final String? agencyId;
  final bool personal;
  final Api? api;
  final Future<void> Function()? onRenewed;
  final ValueListenable<int>? refreshTrigger;

  @override
  State<RenewalReminders> createState() => _RenewalRemindersState();
}

class _RenewalRemindersState extends State<RenewalReminders> {
  late final _api = widget.api ?? Api();
  late Future<List<RenewalReminder>> _future = _fetch();
  final _hidden = <String>{};
  String? _busy;

  Future<List<RenewalReminder>> _fetch() =>
      widget.agencyId == null && !widget.personal
      ? _api.renewals()
      : _api.renewalWork(agencyId: widget.agencyId, personal: widget.personal);

  @override
  void initState() {
    super.initState();
    widget.refreshTrigger?.addListener(_reload);
  }

  @override
  void didUpdateWidget(covariant RenewalReminders oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.refreshTrigger != widget.refreshTrigger) {
      oldWidget.refreshTrigger?.removeListener(_reload);
      widget.refreshTrigger?.addListener(_reload);
    }
    if (oldWidget.agencyId != widget.agencyId ||
        oldWidget.personal != widget.personal) {
      _reload();
    }
  }

  @override
  void dispose() {
    widget.refreshTrigger?.removeListener(_reload);
    super.dispose();
  }

  void _reload() {
    if (!mounted) return;
    setState(() {
      _future = _fetch();
    });
  }

  Future<void> _respond(String id, String choice) async {
    setState(() => _busy = id);
    try {
      await _api.respondToRenewal(id, choice);
      if (mounted) setState(() => _hidden.add(id));
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _start(String id) async {
    var renewedOngoing = false;
    final inspectionId = await Navigator.of(context).push<String>(
      kiviloModalRoute(
        (_) => RenewalScreen(
          tenancyId: id,
          api: _api,
          agencyId: widget.agencyId,
          billing: AppleBilling.current ?? PlayBilling.current,
          onOngoingRenewed: () {
            renewedOngoing = true;
            if (mounted) setState(() => _hidden.add(id));
          },
        ),
      ),
    );
    if (!mounted) return;
    if (inspectionId != null) {
      setState(() => _hidden.add(id));
      await Navigator.of(context).push<void>(
        MaterialPageRoute(
          builder: (_) => InspectionScreen(id: inspectionId, api: _api),
        ),
      );
      if (mounted) await widget.onRenewed?.call();
      return;
    }
    if (renewedOngoing) {
      setState(() => _hidden.add(id));
      await widget.onRenewed?.call();
    }
  }

  @override
  Widget build(BuildContext context) => AnimatedSize(
    duration: MediaQuery.disableAnimationsOf(context)
        ? Duration.zero
        : const Duration(milliseconds: 200),
    curve: Curves.easeOutCubic,
    alignment: Alignment.topCenter,
    child: FutureBuilder<List<RenewalReminder>>(
    future: _future,
    builder: (context, snapshot) {
      if (snapshot.hasError) {
        return Padding(
          padding: const EdgeInsets.only(top: 12),
          child: Text(
            t.renewalRemindersFailed,
            style: Theme.of(context).textTheme.bodySmall,
          ),
        );
      }
      if (!snapshot.hasData) return const SizedBox.shrink();
      return Column(
        children: [
          for (final reminder in snapshot.data!.where(
            (value) => !_hidden.contains(value.id),
          ))
            Card(
              margin: const EdgeInsets.only(top: 12),
              color: context.kivilo.amberSoft,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            t.renewalDue,
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                        ),
                        IconButton(
                          tooltip: t.dismissRenewal,
                          onPressed: _busy == null
                              ? () => _respond(reminder.id, 'DISMISSED')
                              : null,
                          icon: const Icon(Icons.close),
                        ),
                      ],
                    ),
                    Text(reminder.property),
                    const SizedBox(height: 4),
                    Text(
                      t.tenancyEnds(reminder.tenant, reminder.endDate),
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                    const SizedBox(height: 12),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      spacing: kiviloButtonGap,
                      children: [
                        FilledButton(
                          onPressed: _busy == null
                              ? () => _start(reminder.id)
                              : null,
                          child: Text(t.startRenewal),
                        ),
                        TextButton(
                          onPressed: _busy == null
                              ? () => _respond(reminder.id, 'NOT_RENEWING')
                              : null,
                          child: Text(t.notRenewing),
                        ),
                        TextButton(
                          onPressed: _busy == null
                              ? () => _respond(reminder.id, 'LATER')
                              : null,
                          child: Text(t.remindWeek),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
        ],
      );
    },
  ),
);
}
