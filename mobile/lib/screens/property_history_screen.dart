import '../l10n/l10n.dart';
import 'package:flutter/material.dart';

import '../models/property_history.dart';
import '../services/api.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';
import '../ui/kivilo_view_tabs.dart';
import '../ui/page_context_title.dart';

/// Every change and deletion at one address, with who made it. Deleted rooms, lines,
/// photos and findings stay restorable for 30 days; the server decides what this viewer
/// may see and restore, and the screen only lays it out.
class PropertyHistoryScreen extends StatefulWidget {
  const PropertyHistoryScreen({super.key, required this.propertyId, this.api});
  final String propertyId;
  final Api? api;

  @override
  State<PropertyHistoryScreen> createState() => _PropertyHistoryScreenState();
}

class _PropertyHistoryScreenState extends State<PropertyHistoryScreen> {
  late final _api = widget.api ?? Api();
  bool _deletions = false;

  /// Bumped when the filter changes, so all changes never show under Deletions.
  int _scope = 0;
  String get _retainKey =>
      'property-history:${widget.propertyId}:${_deletions ? 'deletions' : 'all'}';
  late Loading<PropertyHistory> _loading = _api.load(
    _load,
    retainKey: _retainKey,
  );
  String? _restoring;

  Future<PropertyHistory> _load() =>
      _api.propertyHistory(widget.propertyId, deletions: _deletions);

  Future<void> _refresh() async {
    final hadData = _loading.latest != null;
    final next = _api.load(
      _load,
      savedFirst: false,
      retainKey: _retainKey,
    );
    setState(() {
      _loading = next;
    });
    try {
      await next.fresh;
    } catch (error) {
      final refusal =
          error is ApiFailure &&
          const {401, 403, 404}.contains(error.statusCode);
      if (mounted && identical(_loading, next) && hadData && !refusal) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    }
  }

  Future<void> _restore(HistoryEvent event) async {
    setState(() => _restoring = event.bin!.id);
    try {
      await _api.restoreFromBin(event.bin!.id);
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(t.restored)));
      await _refresh();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _restoring = null);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      centerTitle: false,
      toolbarHeight: 72,
      title: StreamBuilder<PropertyHistory>(
        initialData: _loading.latest,
        stream: _loading.stream,
        builder: (context, snapshot) => PageContextTitle(
          title: t.changeLog,
          contextLabel: snapshot.data?.address ?? 'Property',
        ),
      ),
    ),
    body: KiviloContent(
      maxWidth: 840,
      child: RefreshIndicator(
        onRefresh: _refresh,
        child: StreamBuilder<PropertyHistory>(
          key: ValueKey(_scope),
          initialData: _loading.latest,
          stream: _loading.stream,
          builder: (context, snapshot) {
            final text = Theme.of(context).textTheme;
            return ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: kiviloScreenPadding,
              children: [
                Text(
                  t.everyChangeAndDeletionWithWhoMade,
                  style: text.bodyMedium,
                ),
                const SizedBox(height: 16),
                KiviloViewTabs(
                  selected: _deletions ? 1 : 0,
                  labels: [t.allChanges, t.deletions],
                  onChanged: (value) {
                    setState(() {
                      _deletions = value == 1;
                      _scope++;
                      _loading = _api.load(
                        _load,
                        retainKey: _retainKey,
                      );
                    });
                  },
                ),
                if (_api.offlineCopy) ...[
                  const SizedBox(height: 12),
                  KiviloNotice(
                    tone: KiviloTone.warning,
                    child: Text(t.offlineShowingPreviouslyLoadedHistory),
                  ),
                ],
                ..._body(context, snapshot),
                const SizedBox(height: 24),
                Text(
                  t.historyIsRecordedFrom23October2026,
                  textAlign: TextAlign.center,
                  style: text.bodySmall,
                ),
              ],
            );
          },
        ),
      ),
    ),
  );

  List<Widget> _body(
    BuildContext context,
    AsyncSnapshot<PropertyHistory> snapshot,
  ) {
    final text = Theme.of(context).textTheme;
    if (!snapshot.hasData && !snapshot.hasError) {
      return const [
        SizedBox(height: 48),
        Center(child: CircularProgressIndicator()),
      ];
    }
    if (snapshot.hasError) {
      return [
        const SizedBox(height: 24),
        KiviloNotice(
          tone: KiviloTone.error,
          child: Text(
            plainError(snapshot.error!),
            style: TextStyle(color: context.kivilo.red),
          ),
        ),
        const SizedBox(height: kiviloButtonGap),
        OutlinedButton(
          onPressed: _refresh,
          child: Text(t.tryAgain),
        ),
      ];
    }
    final events = snapshot.data!.events;
    if (events.isEmpty) {
      final kivilo = context.kivilo;
      return [
        const SizedBox(height: 24),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              children: [
                Container(
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(
                    color: kivilo.surfaceRaised,
                    borderRadius: BorderRadius.circular(14),
                  ),
                  alignment: Alignment.center,
                  child: Icon(
                    _deletions ? Icons.delete_outline : Icons.history,
                    color: kivilo.inkSecondary,
                  ),
                ),
                const SizedBox(height: 12),
                Text(
                  _deletions ? t.nothingHasBeenDeleted : t.noChangesRecordedYet,
                  textAlign: TextAlign.center,
                  style: text.titleMedium,
                ),
                if (_deletions) ...[
                  const SizedBox(height: 8),
                  TextButton(
                    style: kiviloTertiaryStyle(context),
                    onPressed: () {
                      setState(() {
                        _deletions = false;
                        _scope++;
                        _loading = _api.load(_load, retainKey: _retainKey);
                      });
                    },
                    child: Text(t.allChanges),
                  ),
                ],
              ],
            ),
          ),
        ),
      ];
    }
    final days = <String, List<HistoryEvent>>{};
    for (final event in events) {
      days
          .putIfAbsent(shortDate(event.at.toIso8601String()), () => [])
          .add(event);
    }
    return [
      for (final MapEntry(key: day, value: dayEvents) in days.entries) ...[
        const SizedBox(height: 24),
        Text(day, style: text.titleMedium),
        const SizedBox(height: 10),
        Card(
          clipBehavior: Clip.antiAlias,
          child: Column(
            children: [
              for (var index = 0; index < dayEvents.length; index++) ...[
                if (index > 0) const Divider(height: 1),
                _row(context, dayEvents[index]),
              ],
            ],
          ),
        ),
      ],
    ];
  }

  Widget _row(BuildContext context, HistoryEvent event) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final local = event.at.toLocal();
    final time =
        '${local.hour % 12 == 0 ? 12 : local.hour % 12}:${local.minute.toString().padLeft(2, '0')}${local.hour < 12 ? 'am' : 'pm'}';
    final bin = event.bin;
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                event.isDeletion ? Icons.delete_outline : Icons.history,
                color: event.isDeletion ? kivilo.red : kivilo.inkSecondary,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text.rich(
                  TextSpan(
                    children: [
                      TextSpan(
                        text: event.actorName,
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      TextSpan(text: ' ${event.summary}'),
                      TextSpan(
                        text: ', $time',
                        style: TextStyle(color: kivilo.inkSecondary),
                      ),
                    ],
                  ),
                  style: text.bodyMedium,
                ),
              ),
            ],
          ),
          for (final change in event.changes)
            Padding(
              padding: const EdgeInsets.only(left: 36, top: 6),
              child: Text(
                '${change.field}: ${change.from ?? 'empty'} → ${change.to ?? 'empty'}',
                style: text.bodySmall,
              ),
            ),
          if (bin != null && bin.restoredAt != null)
            Padding(
              padding: const EdgeInsets.only(left: 36, top: 8),
              child: Text(t.restoredLabel, style: text.bodySmall),
            )
          else if (bin != null && bin.restorable)
            Padding(
              padding: const EdgeInsets.only(left: 36, top: 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'In the bin until ${shortDate(bin.expiresAt.toIso8601String())}',
                    style: text.bodySmall,
                  ),
                  const SizedBox(height: 8),
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: _restoring == null
                          ? () => _restore(event)
                          : null,
                      icon: const Icon(Icons.replay),
                      label: Text(
                        _restoring == bin.id ? t.restoring : t.restore,
                      ),
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
