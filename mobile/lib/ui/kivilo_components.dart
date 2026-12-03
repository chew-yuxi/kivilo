import 'package:flutter/material.dart';

import 'kivilo_layout.dart';
import '../l10n/l10n.dart';
import 'kivilo_theme.dart';

class KiviloSegmentOption<T> {
  const KiviloSegmentOption({
    required this.value,
    required this.label,
    this.icon,
  });

  final T value;
  final String label;
  final IconData? icon;
}

class KiviloSegmentedControl<T> extends StatelessWidget {
  const KiviloSegmentedControl({
    super.key,
    required this.value,
    required this.options,
    required this.onChanged,
    this.allowEmptySelection = false,
  });

  final T? value;
  final List<KiviloSegmentOption<T>> options;
  final ValueChanged<T?>? onChanged;
  final bool allowEmptySelection;

  @override
  Widget build(BuildContext context) {
    final selectedIndex = options.indexWhere((option) => option.value == value);
    return KiviloTapFeedback(
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: KiviloColors.choiceTrack,
          borderRadius: BorderRadius.circular(14),
        ),
        child: Padding(
          padding: const EdgeInsets.all(3),
          child: Stack(
            children: [
              if (selectedIndex >= 0)
                Positioned.fill(
                  child: AnimatedAlign(
                    duration: MediaQuery.disableAnimationsOf(context)
                        ? Duration.zero
                        : const Duration(milliseconds: 180),
                    curve: Curves.easeOut,
                    alignment: AlignmentDirectional(
                      options.length == 1
                          ? 0
                          : 2 * selectedIndex / (options.length - 1) - 1,
                      0,
                    ),
                    child: FractionallySizedBox(
                      widthFactor: 1 / options.length,
                      heightFactor: 1,
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(11),
                          boxShadow: [
                            BoxShadow(
                              color: KiviloColors.ink.withValues(alpha: 0.12),
                              blurRadius: 3,
                              offset: const Offset(0, 1),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              Row(
                children: [
                  for (final option in options)
                    Expanded(
                      child: _KiviloSegment<T>(
                        option: option,
                        selected: option.value == value,
                        onTap: onChanged == null
                            ? null
                            : () => onChanged!(
                                allowEmptySelection && option.value == value
                                    ? null
                                    : option.value,
                              ),
                      ),
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _KiviloSegment<T> extends StatelessWidget {
  const _KiviloSegment({
    required this.option,
    required this.selected,
    required this.onTap,
  });

  final KiviloSegmentOption<T> option;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final foreground = onTap == null
        ? KiviloColors.muted
        : selected
        ? KiviloColors.pinkDark
        : KiviloColors.body;
    return Semantics(
      button: true,
      selected: selected,
      enabled: onTap != null,
      inMutuallyExclusiveGroup: true,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(11),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 44),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  if (option.icon != null) ...[
                    Icon(option.icon, size: 18, color: foreground),
                    const SizedBox(width: 6),
                  ],
                  Flexible(
                    child: Text(
                      option.label,
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: foreground,
                        fontSize: 14,
                        fontWeight: selected
                            ? FontWeight.w600
                            : FontWeight.w500,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// A progress bar that glides to each new value instead of jumping, so an upload that
/// reports in steps reads as steady movement. It holds still when the phone asks for
/// reduced motion. A null value is indeterminate.
class KiviloProgressBar extends StatelessWidget {
  const KiviloProgressBar({
    super.key,
    required this.value,
    required this.color,
    this.minHeight = 6,
  });

  final double? value;
  final Color color;
  final double minHeight;

  @override
  Widget build(BuildContext context) {
    LinearProgressIndicator bar(double? shown) => LinearProgressIndicator(
      value: shown,
      minHeight: minHeight,
      borderRadius: BorderRadius.circular(minHeight),
      color: color,
      backgroundColor: KiviloColors.border,
    );
    final target = value;
    if (target == null) return bar(null);
    return TweenAnimationBuilder<double>(
      tween: Tween(end: target),
      duration: MediaQuery.disableAnimationsOf(context)
          ? Duration.zero
          : const Duration(milliseconds: 450),
      curve: Curves.easeOutCubic,
      builder: (context, shown, _) => bar(shown),
    );
  }
}

Future<T?> showKiviloDrawer<T>({
  required BuildContext context,
  required WidgetBuilder builder,
}) => showModalBottomSheet<T>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  showDragHandle: true,
  builder: builder,
);

class KiviloDrawer extends StatelessWidget {
  const KiviloDrawer({
    super.key,
    required this.title,
    required this.content,
    this.actions = const [],
  });

  final Widget title;
  final Widget content;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(
        20,
        4,
        20,
        20 + MediaQuery.viewInsetsOf(context).bottom,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          DefaultTextStyle.merge(
            style: Theme.of(context).textTheme.titleLarge,
            child: title,
          ),
          const SizedBox(height: 12),
          Flexible(child: SingleChildScrollView(child: content)),
          if (actions.isNotEmpty) ...[
            const SizedBox(height: 20),
            if (actions.length <= 2)
              Row(
                children: [
                  for (var index = 0; index < actions.length; index++) ...[
                    if (index > 0) const SizedBox(width: 10),
                    Expanded(child: actions[index]),
                  ],
                ],
              )
            else
              LayoutBuilder(
                builder: (context, constraints) {
                  if (constraints.maxWidth >= 420) {
                    return Row(
                      children: [
                        for (var index = 0; index < actions.length; index++) ...[
                          if (index > 0) const SizedBox(width: 10),
                          Expanded(child: actions[index]),
                        ],
                      ],
                    );
                  }
                  final trailing = actions.sublist(1);
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      for (var i = 0; i < trailing.length; i += 2) ...[
                        if (i > 0) const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(child: trailing[i]),
                            if (i + 1 < trailing.length) ...[
                              const SizedBox(width: 10),
                              Expanded(child: trailing[i + 1]),
                            ],
                          ],
                        ),
                      ],
                      const SizedBox(height: 10),
                      actions.first,
                    ],
                  );
                },
              ),
          ],
        ],
      ),
    );
  }
}

/// Every action stays visible to everyone working a property. One this person may not
/// do explains who can, instead of disappearing. The server refuses it on its own; the
/// caller decides from its permission flags, never from a server error.
Future<void> showLockedAction(
  BuildContext context, {
  required String action,
  required String who,
  List<String> askNames = const [],
}) => showKiviloDrawer<void>(
  context: context,
  builder: (sheetContext) => KiviloDrawer(
    title: Text(action),
    content: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Icon(Icons.lock_outline, color: KiviloColors.muted),
        const SizedBox(width: 12),
        Expanded(
          child: Text(
            'Only $who can do this.'
            '${askNames.isEmpty ? '' : ' Ask ${listNames(askNames)}.'}',
          ),
        ),
      ],
    ),
    actions: [
      FilledButton(
        onPressed: () => Navigator.pop(sheetContext),
        child: const Text('OK'),
      ),
    ],
  ),
);

/// "Yuxi", "Yuxi or Nimin", "Yuxi, Jac or Nimin".
String listNames(List<String> names) => names.length <= 1
    ? names.join()
    : '${names.sublist(0, names.length - 1).join(', ')} or ${names.last}';

class KiviloMark extends StatelessWidget {
  const KiviloMark({super.key, this.size = 34});
  final double size;

  @override
  Widget build(BuildContext context) => Container(
    width: size,
    height: size,
    decoration: BoxDecoration(
      color: KiviloColors.pink,
      borderRadius: BorderRadius.circular(size * 0.28),
    ),
    alignment: Alignment.center,
    child: Container(
      width: size * 0.36,
      height: size * 0.36,
      decoration: const BoxDecoration(
        color: Colors.white,
        shape: BoxShape.circle,
      ),
    ),
  );
}

/// The small pink capitals above a title, e.g. "YOUR NEXT STEP".
class KiviloEyebrow extends StatelessWidget {
  const KiviloEyebrow(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) => Text(
    text.toUpperCase(),
    style: const TextStyle(
      color: KiviloColors.pinkDark,
      fontSize: 11,
      fontWeight: FontWeight.w700,
      letterSpacing: 1.1,
    ),
  );
}

enum KiviloTone { info, warning, error, success }

/// One banner for every notice: offline, waiting, a refusal, an agreement.
class KiviloNotice extends StatelessWidget {
  const KiviloNotice({super.key, required this.tone, required this.child});
  final KiviloTone tone;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final (fill, border) = switch (tone) {
      KiviloTone.info => (KiviloColors.pinkSoft, KiviloColors.pinkBorder),
      KiviloTone.warning => (KiviloColors.amberSoft, KiviloColors.amberBorder),
      KiviloTone.error => (KiviloColors.redSoft, KiviloColors.redBorder),
      KiviloTone.success => (KiviloColors.greenSoft, KiviloColors.greenBorder),
    };
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: fill,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: border),
      ),
      child: child,
    );
  }
}

/// A whole screen that could not load, or has nothing in it yet. Scrollable by
/// default so it works inside a RefreshIndicator, or non-scrollable inside a ListView.
class KiviloMessage extends StatelessWidget {
  const KiviloMessage({
    super.key,
    required this.icon,
    required this.title,
    required this.body,
    this.actionLabel,
    this.onAction,
    this.extra,
    this.scrollable = true,
  });
  final IconData icon;
  final String title;
  final String body;
  final String? actionLabel;
  final VoidCallback? onAction;
  final Widget? extra;
  final bool scrollable;

  @override
  Widget build(BuildContext context) {
    final children = <Widget>[
      Center(child: Icon(icon, size: 36, color: KiviloColors.subtle)),
      const SizedBox(height: 14),
      Text(
        title,
        textAlign: TextAlign.center,
        style: Theme.of(context).textTheme.titleMedium,
      ),
      const SizedBox(height: 6),
      Text(body, textAlign: TextAlign.center),
      if (actionLabel != null) ...[
        const SizedBox(height: 16),
        OutlinedButton(onPressed: onAction, child: Text(actionLabel!)),
      ],
      ?extra,
    ];
    if (!scrollable) {
      return Padding(
        padding: const EdgeInsets.fromLTRB(32, 48, 32, 32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: children,
        ),
      );
    }
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(32, 80, 32, 32),
      children: children,
    );
  }
}

class KiviloSectionHeading extends StatelessWidget {
  const KiviloSectionHeading({
    super.key,
    required this.title,
    this.subtitle,
    this.action,
  });

  final String title;
  final String? subtitle;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final heading = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title, style: Theme.of(context).textTheme.titleLarge),
        if (subtitle != null) ...[
          const SizedBox(height: 4),
          Text(subtitle!, style: Theme.of(context).textTheme.bodyMedium),
        ],
      ],
    );
    if (action == null) return heading;
    return LayoutBuilder(
      builder: (context, constraints) {
        final stacked =
            constraints.maxWidth < 320 ||
            MediaQuery.textScalerOf(context).scale(16) > 20;
        if (stacked) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              heading,
              const SizedBox(height: kiviloButtonGap),
              action!,
            ],
          );
        }
        return Row(
          children: [
            Expanded(child: heading),
            const SizedBox(width: kiviloButtonGap),
            action!,
          ],
        );
      },
    );
  }
}

class KiviloSelectOption<T> {
  const KiviloSelectOption({
    required this.value,
    required this.label,
    this.description,
    this.icon,
    this.action = false,
    this.group,
  });

  final T value;
  final String label;
  final String? description;
  final IconData? icon;

  /// A heading the sheet shows above the first option of each run of a group.
  final String? group;

  /// Goes somewhere rather than being a value to hold, so it has no radio.
  final bool action;
}

class KiviloSelectField<T> extends StatelessWidget {
  const KiviloSelectField({
    super.key,
    required this.label,
    required this.value,
    required this.options,
    required this.onChanged,
    this.sheetTitle,
    this.enabled = true,
  });

  final String label;
  final T value;
  final List<KiviloSelectOption<T>> options;
  final ValueChanged<T> onChanged;
  final String? sheetTitle;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    final selected = options.firstWhere(
      (option) => option.value == value,
      orElse: () => options.first,
    );
    return Semantics(
      button: true,
      enabled: enabled,
      label: label,
      value: selected.label,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: enabled ? () => _showOptions(context) : null,
          borderRadius: BorderRadius.circular(12),
          child: Ink(
            decoration: BoxDecoration(
              color: enabled ? Colors.white : KiviloColors.disabled,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: KiviloColors.field),
            ),
            padding: const EdgeInsets.fromLTRB(16, 10, 10, 10),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(label, style: Theme.of(context).textTheme.bodySmall),
                      const SizedBox(height: 3),
                      Text(
                        selected.label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.titleMedium
                            ?.copyWith(
                              color: enabled
                                  ? KiviloColors.ink
                                  : KiviloColors.muted,
                            ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 12),
                Container(
                  width: 38,
                  height: 38,
                  decoration: BoxDecoration(
                    color: enabled
                        ? KiviloColors.pinkSoft
                        : KiviloColors.border,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(
                    Icons.keyboard_arrow_down_rounded,
                    color: enabled ? KiviloColors.pinkDark : KiviloColors.muted,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _showOptions(BuildContext context) async {
    final result = await showModalBottomSheet<_KiviloSelection<T>>(
      context: context,
      useSafeArea: true,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetContext) => _KiviloSelectSheet<T>(
        title: sheetTitle ?? t.chooseLabel(label),
        value: value,
        options: options,
      ),
    );
    if (result != null && context.mounted) onChanged(result.value);
  }
}

class _KiviloSelection<T> {
  const _KiviloSelection(this.value);
  final T value;
}

class _KiviloSelectSheet<T> extends StatelessWidget {
  const _KiviloSelectSheet({
    required this.title,
    required this.value,
    required this.options,
  });

  final String title;
  final T value;
  final List<KiviloSelectOption<T>> options;

  @override
  Widget build(BuildContext context) => Container(
    constraints: BoxConstraints(
      maxHeight: MediaQuery.sizeOf(context).height * 0.78,
    ),
    decoration: const BoxDecoration(
      color: Colors.white,
      borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
    ),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        const SizedBox(height: 10),
        Container(
          width: 38,
          height: 4,
          decoration: BoxDecoration(
            color: KiviloColors.border,
            borderRadius: BorderRadius.circular(99),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 18, 12, 10),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  title,
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ),
              IconButton(
                tooltip: t.close,
                onPressed: () => Navigator.pop(context),
                icon: const Icon(Icons.close_rounded),
              ),
            ],
          ),
        ),
        Flexible(
          child: ListView.separated(
            shrinkWrap: true,
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
            itemCount: options.length,
            separatorBuilder: (_, _) => const SizedBox(height: 8),
            itemBuilder: (context, index) {
              final option = options[index];
              final isSelected = option.value == value;
              final heading =
                  option.group != null &&
                      (index == 0 || options[index - 1].group != option.group)
                  ? option.group
                  : null;
              final tile = Material(
                color: isSelected ? KiviloColors.pinkSoft : Colors.white,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                  side: BorderSide(
                    color: isSelected ? KiviloColors.pink : KiviloColors.border,
                    width: isSelected ? 1.5 : 1,
                  ),
                ),
                clipBehavior: Clip.antiAlias,
                child: ListTile(
                  minTileHeight: 60,
                  contentPadding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 3,
                  ),
                  leading: option.icon == null
                      ? null
                      : Icon(
                          option.icon,
                          color: isSelected
                              ? KiviloColors.pinkDark
                              : KiviloColors.muted,
                        ),
                  title: Text(
                    option.label,
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  subtitle: option.description == null
                      ? null
                      : Text(option.description!),
                  trailing: option.action
                      ? const Icon(
                          Icons.chevron_right,
                          color: KiviloColors.subtle,
                        )
                      : AnimatedContainer(
                          duration: const Duration(milliseconds: 160),
                          width: 24,
                          height: 24,
                          decoration: BoxDecoration(
                            color: isSelected
                                ? KiviloColors.pink
                                : Colors.transparent,
                            shape: BoxShape.circle,
                            border: Border.all(
                              color: isSelected
                                  ? KiviloColors.pink
                                  : KiviloColors.subtle,
                            ),
                          ),
                          child: isSelected
                              ? const Icon(
                                  Icons.check_rounded,
                                  size: 16,
                                  color: Colors.white,
                                )
                              : null,
                        ),
                  onTap: () =>
                      Navigator.pop(context, _KiviloSelection<T>(option.value)),
                ),
              );
              if (heading == null) return tile;
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Padding(
                    padding: EdgeInsets.fromLTRB(4, index == 0 ? 0 : 12, 4, 8),
                    child: Semantics(
                      header: true,
                      child: KiviloEyebrow(heading),
                    ),
                  ),
                  tile,
                ],
              );
            },
          ),
        ),
      ],
    ),
  );
}

Map<String, String> get maintenanceStatusLabels => {
  'REPORTED': t.statusReported,
  'ACKNOWLEDGED': t.statusAcknowledged,
  'SCHEDULED': t.statusScheduled,
  'AWAITING_CONFIRMATION': t.statusAwaitingConfirmation,
  'RESOLVED': t.statusResolved,
  'CLOSED_NO_ACTION': t.statusClosed,
};

class KiviloStatusPill extends StatelessWidget {
  const KiviloStatusPill({super.key, required this.status});
  final String status;

  @override
  Widget build(BuildContext context) {
    final (label, foreground, background) = switch (status) {
      'COMPLETED' => (
        t.statusCompleted,
        KiviloColors.green,
        KiviloColors.greenSoft,
      ),
      'REVIEWED' => (
        t.roomReviewed,
        KiviloColors.green,
        KiviloColors.greenSoft,
      ),
      'AWAITING_SIGNATURE' => (
        t.statusAwaitingSignatures,
        KiviloColors.amber,
        KiviloColors.amberSoft,
      ),
      'REVIEW' => (
        t.roomNeedsReview,
        KiviloColors.amber,
        KiviloColors.amberSoft,
      ),
      // PROCESSING and FAILED are left over from AI drafting; nothing sets them now.
      'CAPTURING' || 'PROCESSING' || 'FAILED' => (
        t.roomCapturing,
        KiviloColors.pinkDark,
        KiviloColors.pinkSoft,
      ),
      'PENDING' => (t.roomNotStarted, KiviloColors.muted, KiviloColors.canvas),
      'REPORTED' => (
        t.statusReported,
        KiviloColors.amber,
        KiviloColors.amberSoft,
      ),
      'ACKNOWLEDGED' => (
        t.statusAcknowledged,
        KiviloColors.pinkDark,
        KiviloColors.pinkSoft,
      ),
      'SCHEDULED' => (
        t.statusScheduled,
        KiviloColors.pinkDark,
        KiviloColors.pinkSoft,
      ),
      'AWAITING_CONFIRMATION' => (
        t.statusAwaitingConfirmation,
        KiviloColors.amber,
        KiviloColors.amberSoft,
      ),
      'RESOLVED' => (
        t.statusResolved,
        KiviloColors.green,
        KiviloColors.greenSoft,
      ),
      'CLOSED_NO_ACTION' => (
        t.statusClosed,
        KiviloColors.muted,
        KiviloColors.canvas,
      ),
      _ => (t.statusDraft, KiviloColors.muted, KiviloColors.canvas),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(99),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: foreground,
          fontSize: 12,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}
