import '../l10n/l10n.dart';
import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart' show ValueListenable;

import '../models/home_tasks.dart';
import '../services/api.dart';
import '../services/notification_route.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';

const homeTaskGroups = {
  'ACTION': 'Needs your action',
  'WAITING': 'Waiting on others',
  'COMING_UP': 'Coming up',
};

/// What a row's date means, in words. Only a passed deadline says overdue.
String? homeTaskDate(HomeTask task, {DateTime? now}) {
  final date = task.date;
  if (date == null) return null;
  final today = (now ?? DateTime.now()).toIso8601String().substring(0, 10);
  return switch (task.dateKind) {
    'DEADLINE' =>
      task.overdue
          ? 'Overdue, due ${calendarDate(date)}'
          : 'Due by ${calendarDate(date)}',
    'ENDS' =>
      date.compareTo(today) < 0
          ? 'Ended ${calendarDate(date)}'
          : 'Ends ${calendarDate(date)}',
    'STARTED' => 'Started ${shortDate(date)}',
    'REPORTED' => 'Reported ${shortDate(date)}',
    'REQUESTED' => 'Requested ${shortDate(date)}',
    _ => null,
  };
}

/// Opens the one screen a row names. That screen authorizes its own read, so a stale
/// row reads "not found" there rather than showing anything it should not.
Future<void> openHomeTask(BuildContext context, Api api, HomeTask task) async {
  final messenger = ScaffoldMessenger.of(context);
  final navigator = Navigator.of(context);
  try {
    final screen = await notificationScreen(task.href, api);
    if (screen == null) {
      messenger.showSnackBar(
        SnackBar(content: Text(t.openThisOnTheKiviloWebsite)),
      );
      return;
    }
    await navigator.push(MaterialPageRoute<void>(builder: (_) => screen));
  } catch (error) {
    messenger.showSnackBar(SnackBar(content: Text(plainError(error))));
  }
}

/// The heading and close icon share a centre line. The tap target reaches the
/// trailing edge so its built-in padding supplies the icon's visual inset.
class ReminderHeading extends StatelessWidget {
  const ReminderHeading({
    super.key,
    required this.heading,
    required this.property,
    required this.onDismiss,
  });

  final Widget heading;
  final String property;
  final VoidCallback onDismiss;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      Expanded(
        child: Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(16, 8, 0, 8),
          child: heading,
        ),
      ),
      IconButton(
        tooltip: t.homeDismissReminder(property),
        constraints: const BoxConstraints.tightFor(width: 48, height: 48),
        onPressed: onDismiss,
        icon: Icon(
          Icons.close,
          size: 20,
          color: context.kivilo.inkSecondary,
        ),
      ),
    ],
  );
}

class HomeTaskRow extends StatelessWidget {
  const HomeTaskRow({
    super.key,
    required this.task,
    required this.onTap,
    this.onDismiss,
  });
  final HomeTask task;
  final VoidCallback onTap;
  final VoidCallback? onDismiss;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final date = homeTaskDate(task);
    final title = Text(task.title, style: text.titleMedium);
    final details = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          task.property,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: text.bodyMedium,
        ),
        if (task.person != null) ...[
          const SizedBox(height: 2),
          Text(task.person!, style: text.bodySmall),
        ],
        if (date != null) ...[
          const SizedBox(height: 2),
          Text(
            date,
            style: text.bodySmall?.copyWith(
              color: task.overdue ? kivilo.red : null,
              fontWeight: task.overdue ? FontWeight.w700 : null,
            ),
          ),
        ],
      ],
    );
    final dismiss = onDismiss;
    if (task.isInspectionReminder && dismiss != null) {
      return InkWell(
        onTap: onTap,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ReminderHeading(
              heading: title,
              property: task.property,
              onDismiss: dismiss,
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 14),
              child: details,
            ),
          ],
        ),
      );
    }
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 8, 14),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [title, const SizedBox(height: 3), details],
              ),
            ),
            const SizedBox(width: 8),
            Icon(Icons.chevron_right, color: kivilo.inkSubtle),
          ],
        ),
      ),
    );
  }
}

/// The heading shows the total rows in this group (with `+` when truncated),
/// matching View all.
class HomeTaskSection extends StatelessWidget {
  const HomeTaskSection({
    super.key,
    required this.group,
    required this.tasks,
    required this.truncated,
    required this.onOpen,
    required this.onViewAll,
    required this.onDismiss,
    this.excludedTaskId,
    this.limit = 5,
  });
  final String group;
  final List<HomeTask> tasks;
  final bool truncated;
  final ValueChanged<HomeTask> onOpen;
  final VoidCallback onViewAll;
  final ValueChanged<HomeTask> onDismiss;

  /// Already shown in Home's inspection shortcut; keep it in the total and View all.
  final String? excludedTaskId;
  final int limit;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final count = '${tasks.length}${truncated ? '+' : ''}';
    final shown = tasks
        .where((task) => task.id != excludedTaskId)
        .take(limit)
        .toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Flexible(
                child: Text(
                  homeTaskGroups[group]!,
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ),
              const SizedBox(width: 8),
              Text(
                count,
                style: Theme.of(context).textTheme.titleMedium?.copyWith(
                  color: kivilo.inkSecondary,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: kiviloHeadingGap),
        Card(
          clipBehavior: Clip.antiAlias,
          child: Column(
            children: [
              for (var i = 0; i < shown.length; i++) ...[
                if (i > 0) const Divider(height: 1),
                HomeTaskRow(
                  task: shown[i],
                  onTap: () => onOpen(shown[i]),
                  onDismiss: () => onDismiss(shown[i]),
                ),
              ],
            ],
          ),
        ),
        if (tasks.length > limit || truncated) ...[
          const SizedBox(height: 8),
          TextButton(onPressed: onViewAll, child: Text('View all $count')),
        ],
      ],
    );
  }
}

/// Every row of one group, read again from the server so finished work leaves the list.
class HomeTaskListScreen extends StatefulWidget {
  const HomeTaskListScreen({
    super.key,
    required this.api,
    required this.group,
    required this.fetch,
    required this.dismissed,
    required this.onDismiss,
    this.includeInspectionReminders = true,
  });
  final Api api;
  final String group;
  final Future<HomeTasks> Function() fetch;
  final ValueListenable<Set<String>> dismissed;
  final ValueChanged<HomeTask> onDismiss;
  final bool includeInspectionReminders;

  @override
  State<HomeTaskListScreen> createState() => _HomeTaskListScreenState();
}

class _HomeTaskListScreenState extends State<HomeTaskListScreen> {
  late Loading<HomeTasks> _loading = widget.api.load(
    widget.fetch,
    retainKey: 'tasks:${widget.group}:${widget.includeInspectionReminders}',
  );

  /// The list renders a failure itself, in place of the rows.
  Future<void> _refresh() async {
    final next = widget.api.load(
      widget.fetch,
      savedFirst: false,
      retainKey: 'tasks:${widget.group}:${widget.includeInspectionReminders}',
    );
    setState(() => _loading = next);
    await next.fresh.then((_) {}, onError: (Object _) {});
  }

  Future<void> _open(HomeTask task) async {
    await openHomeTask(context, widget.api, task);
    if (mounted) await _refresh();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(homeTaskGroups[widget.group]!)),
    body: KiviloContent(
      child: RefreshIndicator(
        onRefresh: _refresh,
        child: StreamBuilder<HomeTasks>(
          initialData: _loading.latest,
          stream: _loading.stream,
          builder: (context, snapshot) {
            if (snapshot.hasError && !snapshot.hasData) {
              return KiviloMessage(
                icon: Icons.cloud_off_outlined,
                title: t.couldNotLoadYourTasks,
                body: plainError(snapshot.error!),
                actionLabel: 'Try again',
                onAction: _refresh,
              );
            }
            if (!snapshot.hasData) {
              return const Center(child: CircularProgressIndicator());
            }
            final data = snapshot.data!;
            return ValueListenableBuilder<Set<String>>(
              valueListenable: widget.dismissed,
              builder: (context, dismissed, _) {
                final tasks = data.group(
                  widget.group,
                  dismissed: dismissed,
                  includeInspectionReminders: widget.includeInspectionReminders,
                );
                if (tasks.isEmpty) {
                  return KiviloMessage(
                    icon: Icons.check_circle_outline,
                    title: t.nothingHereNow,
                    body: data
                            .group(
                              widget.group,
                              includeInspectionReminders:
                                  widget.includeInspectionReminders,
                            )
                            .isEmpty
                        ? 'Everything in this list has been dealt with.'
                        : t.homeDismissedRemindersHint,
                    actionLabel: 'Back to properties',
                    onAction: () => Navigator.of(context).maybePop(),
                  );
                }
                return ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: kiviloScreenPadding,
                  children: [
                    Card(
                      clipBehavior: Clip.antiAlias,
                      child: Column(
                        children: [
                          for (var i = 0; i < tasks.length; i++) ...[
                            if (i > 0) const Divider(height: 1),
                            HomeTaskRow(
                              task: tasks[i],
                              onTap: () => _open(tasks[i]),
                              onDismiss: () => widget.onDismiss(tasks[i]),
                            ),
                          ],
                        ],
                      ),
                    ),
                    if (data.truncated) ...[
                      const SizedBox(height: 12),
                      KiviloNotice(
                        tone: KiviloTone.info,
                        child: Text(t.thereIsMoreThanOneScreenOf),
                      ),
                    ],
                  ],
                );
              },
            );
          },
        ),
      ),
    ),
  );
}
