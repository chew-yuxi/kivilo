import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../models/maintenance.dart';
import '../services/api.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_theme.dart';
import '../ui/page_context_title.dart';
import 'inspection_screen.dart';
import 'property_settings_screen.dart';
import 'maintenance_case_screen.dart';
import 'report_screen.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_components.dart';

/// Everything settled at one address, newest first. The server decides which tenancies
/// this viewer may see; the screen only lays them out.
class PropertyTimelineScreen extends StatefulWidget {
  const PropertyTimelineScreen({
    super.key,
    required this.propertyId,
    this.api,
    this.showPropertySettings = false,
  });
  final bool showPropertySettings;
  final String propertyId;
  final Api? api;

  @override
  State<PropertyTimelineScreen> createState() => _PropertyTimelineScreenState();
}

class _PropertyTimelineScreenState extends State<PropertyTimelineScreen> {
  late final _api = widget.api ?? Api();
  late Loading<PropertyTimeline> _loading = _api.load(
    () => _api.propertyTimeline(widget.propertyId),
    retainKey: 'property-timeline:${widget.propertyId}',
  );

  Future<void> _refresh() async {
    final next = _api.load(
      () => _api.propertyTimeline(widget.propertyId),
      savedFirst: false,
      retainKey: 'property-timeline:${widget.propertyId}',
    );
    setState(() {
      _loading = next;
    });
    await next.fresh;
  }

  bool _canOpen(TimelineEvent event) => switch (event.linkType) {
    'inspection' || 'maintenance' => event.linkId != null,
    _ => event.reportId != null,
  };

  Future<void> _open(TimelineEvent event) async {
    final screen = switch (event.linkType) {
      'inspection' when event.linkId != null => InspectionScreen(
        id: event.linkId!,
        api: _api,
      ),
      'maintenance' when event.linkId != null => MaintenanceCaseScreen(
        caseId: event.linkId!,
        api: _api,
      ),
      _ when event.reportId != null => ReportScreen(
        id: event.reportId!,
        api: _api,
      ),
      _ => null,
    };
    if (screen == null) return;
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        // The agent's working copy when they may open it, otherwise the signed report.
        builder: (_) => screen,
      ),
    );
    if (mounted) await _refresh();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      centerTitle: false,
      toolbarHeight: 72,
      title: StreamBuilder<PropertyTimeline>(
        stream: _loading.stream,
        builder: (context, snapshot) => PageContextTitle(
          title: t.tenancyTimeline,
          contextLabel: snapshot.data?.property ?? t.propertyHistory,
        ),
      ),
    ),
    body: KiviloContent(
      maxWidth: 840,
      child: StreamBuilder<PropertyTimeline>(
        stream: _loading.stream,
        builder: (context, snapshot) {
          if (!snapshot.hasData && !snapshot.hasError) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            return KiviloMessage(
              icon: Icons.cloud_off_outlined,
              title: t.couldNotLoadTheTimeline,
              body: plainError(snapshot.error!),
              actionLabel: 'Try again',
              onAction: _refresh,
            );
          }
          final timeline = snapshot.data!;
          final text = Theme.of(context).textTheme;
          final months = <String, List<TimelineEvent>>{};
          for (final event in timeline.events) {
            months.putIfAbsent(monthYear(event.at), () => []).add(event);
          }
          return RefreshIndicator(
            onRefresh: _refresh,
            child: ListView(
              padding: kiviloScreenPadding,
              children: [
                KiviloEyebrow(t.timelineEyebrow),
                const SizedBox(height: 4),
                Text(timeline.property, style: text.headlineMedium),
                const SizedBox(height: 6),
                Text(t.timelineDetail, style: text.bodyMedium),
                if (widget.showPropertySettings) ...[
                  const SizedBox(height: 16),
                  OutlinedButton(
                    onPressed: () async {
                      await Navigator.of(context).push<void>(
                        MaterialPageRoute(
                          builder: (_) => PropertySettingsScreen(
                            propertyId: widget.propertyId,
                            api: _api,
                          ),
                        ),
                      );
                      if (mounted) await _refresh();
                    },
                    child: Text(t.propertySettings),
                  ),
                ],
                if (timeline.events.isEmpty) ...[
                  const SizedBox(height: 24),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Text(
                        t.timelineEmpty,
                        textAlign: TextAlign.center,
                        style: text.bodyMedium,
                      ),
                    ),
                  ),
                ],
                for (final MapEntry(key: month, value: events)
                    in months.entries) ...[
                  const SizedBox(height: 24),
                  Text(month, style: text.titleMedium),
                  const SizedBox(height: 10),
                  Card(
                    clipBehavior: Clip.antiAlias,
                    child: Column(
                      children: [
                        for (var index = 0; index < events.length; index++) ...[
                          if (index > 0) const Divider(height: 1, indent: 60),
                          _EventRow(
                            event: events[index],
                            onTap: _canOpen(events[index])
                                ? () => _open(events[index])
                                : null,
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ],
            ),
          );
        },
      ),
    ),
  );
}

class _EventRow extends StatelessWidget {
  const _EventRow({required this.event, required this.onTap});
  final TimelineEvent event;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final (icon, color, background) = switch (event.kind) {
      'TENANCY_STARTED' => (
        Icons.meeting_room_outlined,
        KiviloColors.pinkDark,
        KiviloColors.pinkSoft,
      ),
      'TENANCY_ENDED' => (
        Icons.logout_outlined,
        KiviloColors.muted,
        KiviloColors.canvas,
      ),
      'CHECK_IN_SIGNED' || 'CHECK_OUT_SIGNED' => (
        Icons.task_alt,
        KiviloColors.green,
        KiviloColors.greenSoft,
      ),
      'ASSESSMENT_PUBLISHED' => (
        Icons.fact_check_outlined,
        KiviloColors.green,
        KiviloColors.greenSoft,
      ),
      'PROBLEM_REPORTED' => (
        Icons.flag_outlined,
        KiviloColors.amber,
        KiviloColors.amberSoft,
      ),
      'REPAIRED' => (
        Icons.build_outlined,
        KiviloColors.pinkDark,
        KiviloColors.pinkSoft,
      ),
      'CONFIRMED_FIXED' => (
        Icons.check_circle_outline,
        KiviloColors.green,
        KiviloColors.greenSoft,
      ),
      'NOT_FIXED' => (Icons.replay, KiviloColors.red, KiviloColors.redSoft),
      'COST_AGREED' => (
        Icons.handshake_outlined,
        KiviloColors.pinkDark,
        KiviloColors.pinkSoft,
      ),
      _ => (
        Icons.do_not_disturb_on_outlined,
        KiviloColors.muted,
        KiviloColors.canvas,
      ),
    };
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 12, 14),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 32,
              height: 32,
              decoration: BoxDecoration(
                color: background,
                shape: BoxShape.circle,
              ),
              child: Icon(icon, size: 16, color: color),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(event.title, style: text.titleSmall),
                  if (event.detail != null) ...[
                    const SizedBox(height: 2),
                    Text(event.detail!, style: text.bodyMedium),
                  ],
                  const SizedBox(height: 2),
                  Text(shortDate(event.at), style: text.bodySmall),
                ],
              ),
            ),
            if (onTap != null)
              const Padding(
                padding: EdgeInsets.only(top: 6),
                child: Icon(Icons.chevron_right, color: KiviloColors.subtle),
              ),
          ],
        ),
      ),
    );
  }
}
