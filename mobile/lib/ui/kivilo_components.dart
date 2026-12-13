import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'kivilo_icons.dart';
import 'kivilo_layout.dart';
import '../l10n/l10n.dart';
import 'kivilo_theme.dart';

/// Fades in freshly fetched images cleanly while keeping cached frames instantaneous.
Widget kiviloImageFadeFrameBuilder(
  BuildContext context,
  Widget child,
  int? frame,
  bool wasSynchronouslyLoaded,
) {
  if (wasSynchronouslyLoaded) return child;
  final reduceMotion = MediaQuery.disableAnimationsOf(context);
  if (reduceMotion) return frame == null ? const SizedBox.shrink() : child;
  return AnimatedOpacity(
    opacity: frame == null ? 0 : 1,
    duration: const Duration(milliseconds: 160),
    curve: Curves.easeOut,
    child: child,
  );
}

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
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final selectedIndex = options.indexWhere((option) => option.value == value);
    return KiviloTapFeedback(
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: dark ? kivilo.surface : const Color(0xFFEEEEF1),
          borderRadius: BorderRadius.circular(14),
          border: dark
              ? Border.all(
                  color: Colors.white.withValues(alpha: 0.04),
                  width: 1,
                )
              : null,
        ),
        child: Padding(
          padding: const EdgeInsets.all(4),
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
                          color: dark
                              ? const Color(0xFF2A2A30)
                              : kivilo.surfaceRaised,
                          borderRadius: BorderRadius.circular(10),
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
                            : () {
                                HapticFeedback.selectionClick();
                                onChanged!(
                                  allowEmptySelection && option.value == value
                                      ? null
                                      : option.value,
                                );
                              },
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
    final kivilo = context.kivilo;
    final foreground = onTap == null
        ? kivilo.inkSubtle
        : selected
        ? kivilo.ink
        : kivilo.inkSecondary;
    return Semantics(
      button: true,
      selected: selected,
      enabled: onTap != null,
      inMutuallyExclusiveGroup: true,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(10),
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
      backgroundColor: context.kivilo.surface,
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

/// Lays out sibling action buttons at equal width and equal height with centered
/// labels and compact horizontal padding, automatically stacking full-width when
/// narrow, at large text scales, or when a button label would wrap onto multiple
/// lines (such as dynamic credit CTAs like "Regenerate (+1 credit)").
class KiviloButtonRow extends StatelessWidget {
  const KiviloButtonRow({
    super.key,
    required this.children,
    this.spacing = kiviloButtonGap,
    this.stackBelowWidth = 0,
    this.stackAboveTextScale = 1.35,
    this.autoStackWhenLong = true,
    this.reverseWhenStacked = false,
  });

  final List<Widget> children;
  final double spacing;
  final double stackBelowWidth;
  final double stackAboveTextScale;
  final bool autoStackWhenLong;
  final bool reverseWhenStacked;

  static Text? _extractDirectLabel(Widget widget) {
    Widget? current = widget;
    if (current is ButtonStyleButton) {
      current = current.child;
    }
    if (current is Text) return current;
    return null;
  }

  static bool _anyLabelTooWide({
    required BuildContext context,
    required List<Widget> children,
    required double maxWidth,
    required double spacing,
  }) {
    if (!maxWidth.isFinite || children.length < 2) return false;
    final perButtonWidth =
        (maxWidth - spacing * (children.length - 1)) / children.length;
    final availableTextWidth = perButtonWidth - 26;
    if (availableTextWidth <= 0) return true;
    final theme = Theme.of(context);
    final baseStyle =
        theme.filledButtonTheme.style?.textStyle?.resolve(const {}) ??
        const TextStyle(fontSize: 15, fontWeight: FontWeight.w600);
    final textDirection = Directionality.of(context);
    final textScaler = MediaQuery.textScalerOf(context);

    for (final child in children) {
      final label = _extractDirectLabel(child);
      if (label == null || label.data == null || label.data!.isEmpty) continue;
      if (label.maxLines == 1 && label.overflow == TextOverflow.ellipsis) {
        continue;
      }
      final painter = TextPainter(
        text: TextSpan(
          text: label.data,
          style: label.style != null
              ? baseStyle.merge(label.style)
              : baseStyle,
        ),
        maxLines: 1,
        textDirection: textDirection,
        textScaler: textScaler,
      )..layout();
      if (painter.width > availableTextWidth) {
        return true;
      }
    }
    return false;
  }

  @override
  Widget build(BuildContext context) {
    if (children.isEmpty) return const SizedBox.shrink();
    if (children.length == 1) {
      return SizedBox(
        width: double.infinity,
        child: DefaultTextStyle.merge(
          textAlign: TextAlign.center,
          child: children.first,
        ),
      );
    }
    return LayoutBuilder(
      builder: (context, constraints) {
        final textScale = MediaQuery.textScalerOf(context).scale(16) / 16;
        final stack =
            (stackBelowWidth > 0 && constraints.maxWidth < stackBelowWidth) ||
            textScale > stackAboveTextScale ||
            (autoStackWhenLong &&
                _anyLabelTooWide(
                  context: context,
                  children: children,
                  maxWidth: constraints.maxWidth,
                  spacing: spacing,
                ));
        if (stack) {
          final ordered = reverseWhenStacked
              ? children.reversed.toList(growable: false)
              : children;
          return Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (var i = 0; i < ordered.length; i++) ...[
                if (i > 0) SizedBox(height: spacing),
                DefaultTextStyle.merge(
                  textAlign: TextAlign.center,
                  child: ordered[i],
                ),
              ],
            ],
          );
        }
        final theme = Theme.of(context);
        const compactPadding = WidgetStatePropertyAll<EdgeInsetsGeometry>(
          EdgeInsets.symmetric(horizontal: 12, vertical: 12),
        );
        final compactTheme = theme.copyWith(
          filledButtonTheme: FilledButtonThemeData(
            style: (theme.filledButtonTheme.style ?? const ButtonStyle())
                .copyWith(padding: compactPadding),
          ),
          outlinedButtonTheme: OutlinedButtonThemeData(
            style: (theme.outlinedButtonTheme.style ?? const ButtonStyle())
                .copyWith(padding: compactPadding),
          ),
          textButtonTheme: TextButtonThemeData(
            style: (theme.textButtonTheme.style ?? const ButtonStyle())
                .copyWith(padding: compactPadding),
          ),
        );
        return Theme(
          data: compactTheme,
          child: IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (var i = 0; i < children.length; i++) ...[
                  if (i > 0) SizedBox(width: spacing),
                  Expanded(
                    child: DefaultTextStyle.merge(
                      textAlign: TextAlign.center,
                      child: children[i],
                    ),
                  ),
                ],
              ],
            ),
          ),
        );
      },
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
          Flexible(
            child: SingleChildScrollView(
              child: AnimatedSize(
                duration: MediaQuery.disableAnimationsOf(context)
                    ? Duration.zero
                    : const Duration(milliseconds: 200),
                curve: Curves.easeOutCubic,
                alignment: Alignment.topCenter,
                child: content,
              ),
            ),
          ),
          if (actions.isNotEmpty) ...[
            const SizedBox(height: 12),
            const Divider(height: 1),
            const SizedBox(height: 14),
            if (actions.length == 1)
              Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  DefaultTextStyle.merge(
                    textAlign: TextAlign.center,
                    child: actions.first,
                  ),
                ],
              )
            else if (actions.length == 2)
              KiviloButtonRow(
                spacing: 10,
                reverseWhenStacked:
                    actions.first is TextButton && actions.last is FilledButton,
                children: actions,
              )
            else
              LayoutBuilder(
                builder: (context, constraints) {
                  if (constraints.maxWidth >= 420) {
                    return KiviloButtonRow(spacing: 10, children: actions);
                  }
                  final trailing = actions.sublist(1);
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      for (var i = 0; i < trailing.length; i += 2) ...[
                        if (i > 0) const SizedBox(height: 10),
                        if (i + 1 < trailing.length)
                          KiviloButtonRow(
                            spacing: 10,
                            children: [trailing[i], trailing[i + 1]],
                          )
                        else
                          DefaultTextStyle.merge(
                            textAlign: TextAlign.center,
                            child: trailing[i],
                          ),
                      ],
                      const SizedBox(height: 10),
                      DefaultTextStyle.merge(
                        textAlign: TextAlign.center,
                        child: actions.first,
                      ),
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
        Icon(Icons.lock_outline, color: sheetContext.kivilo.inkSubtle),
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
  const KiviloMark({
    super.key,
    this.size = 34,
    this.outline = false,
    this.color,
  });

  final double size;
  final bool outline;
  final Color? color;

  @override
  Widget build(BuildContext context) =>
      KiviloOpenDoorMark(size: size, outline: outline, color: color);
}

/// Circular warm-blush monogram badge for the signed-in user or team.
class KiviloMonogramAvatar extends StatelessWidget {
  const KiviloMonogramAvatar({
    super.key,
    required this.name,
    this.size = 36,
    this.onTap,
    this.tooltip,
  });

  final String name;
  final double size;
  final VoidCallback? onTap;
  final String? tooltip;

  static String initialsFor(String raw) {
    final parts = raw
        .trim()
        .split(RegExp(r'\s+'))
        .where((part) => part.isNotEmpty)
        .toList();
    if (parts.isEmpty) return 'K';
    if (parts.length == 1) {
      final single = parts.first.characters.first.toUpperCase();
      return single;
    }
    final first = parts.first.characters.first.toUpperCase();
    final last = parts.last.characters.first.toUpperCase();
    return '$first$last';
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final badge = Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: dark ? const Color(0xFF222226) : kivilo.surface,
        shape: BoxShape.circle,
        border: dark
            ? Border.all(color: Colors.white.withValues(alpha: 0.04), width: 1)
            : null,
      ),
      alignment: Alignment.center,
      child: Text(
        initialsFor(name),
        style: TextStyle(
          color: kivilo.ink,
          fontSize: size * 0.36,
          fontWeight: FontWeight.w700,
          letterSpacing: -0.3,
          height: 1,
        ),
      ),
    );
    if (onTap == null) return badge;
    final label = tooltip ?? 'Account menu';
    return Semantics(
      button: true,
      label: label,
      excludeSemantics: true,
      child: Tooltip(
        message: label,
        excludeFromSemantics: true,
        child: Material(
          color: Colors.transparent,
          child: InkResponse(
            onTap: onTap,
            radius: size * 0.65,
            child: ConstrainedBox(
              constraints: BoxConstraints(
                minWidth: size < 44 ? 44 : size,
                minHeight: size < 44 ? 44 : size,
              ),
              child: Center(widthFactor: 1, heightFactor: 1, child: badge),
            ),
          ),
        ),
      ),
    );
  }
}

/// Horizontal row of compact stadium filter pills (`38px` tall, `44px` touch target).
class KiviloFilterPills extends StatefulWidget {
  const KiviloFilterPills({
    super.key,
    required this.labels,
    required this.selected,
    required this.onChanged,
    this.counts,
  });

  final List<String> labels;
  final int selected;
  final ValueChanged<int> onChanged;
  final List<String?>? counts;

  @override
  State<KiviloFilterPills> createState() => _KiviloFilterPillsState();
}

class _KiviloFilterPillsState extends State<KiviloFilterPills> {
  final List<GlobalKey> _keys = [];

  @override
  void initState() {
    super.initState();
    _syncKeys();
  }

  @override
  void didUpdateWidget(KiviloFilterPills oldWidget) {
    super.didUpdateWidget(oldWidget);
    _syncKeys();
    if (widget.selected != oldWidget.selected) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted ||
            widget.selected < 0 ||
            widget.selected >= _keys.length) {
          return;
        }
        final pillContext = _keys[widget.selected].currentContext;
        if (pillContext == null) return;
        final scrollable = Scrollable.maybeOf(pillContext);
        final pillBox = pillContext.findRenderObject() as RenderBox?;
        final viewportBox =
            scrollable?.context.findRenderObject() as RenderBox?;
        if (pillBox != null &&
            viewportBox != null &&
            pillBox.hasSize &&
            viewportBox.hasSize) {
          final pillLeft = pillBox.localToGlobal(Offset.zero).dx;
          final pillRight = pillLeft + pillBox.size.width;
          final viewLeft = viewportBox.localToGlobal(Offset.zero).dx;
          final viewRight = viewLeft + viewportBox.size.width;
          if (pillLeft >= viewLeft && pillRight <= viewRight) {
            return;
          }
        }
        final reduceMotion = MediaQuery.disableAnimationsOf(context);
        Scrollable.ensureVisible(
          pillContext,
          alignment: 0.35,
          duration: reduceMotion
              ? Duration.zero
              : const Duration(milliseconds: 220),
          curve: Curves.easeOutCubic,
        );
      });
    }
  }

  void _syncKeys() {
    while (_keys.length < widget.labels.length) {
      _keys.add(GlobalKey());
    }
    if (_keys.length > widget.labels.length) {
      _keys.length = widget.labels.length;
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final activeBg = dark ? Colors.white : kivilo.ink;
    final activeFg = dark ? Colors.black : Colors.white;
    final idleBorder = Colors.white.withValues(alpha: 0.03);
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: [
          for (var i = 0; i < widget.labels.length; i++) ...[
            if (i > 0) const SizedBox(width: 8),
            () {
              final count = (widget.counts != null && i < widget.counts!.length)
                  ? widget.counts![i]
                  : null;
              final hasCount = count != null && count.isNotEmpty;
              final isSelected = i == widget.selected;
              final labelStyle = TextStyle(
                color: isSelected ? activeFg : kivilo.pillIdleFg,
                fontSize: 14,
                fontWeight: FontWeight.w600,
                letterSpacing: -0.1,
              );
              return Semantics(
                key: _keys[i],
                button: true,
                selected: isSelected,
                child: Material(
                  color: Colors.transparent,
                  child: InkWell(
                    onTap: () {
                      if (!isSelected) {
                        HapticFeedback.selectionClick();
                        widget.onChanged(i);
                      }
                    },
                    borderRadius: BorderRadius.circular(999),
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(minHeight: 44),
                      child: Center(
                        widthFactor: 1,
                        child: AnimatedContainer(
                          duration: reduceMotion
                              ? Duration.zero
                              : const Duration(milliseconds: 160),
                          height: 38,
                          padding: const EdgeInsets.symmetric(horizontal: 16),
                          decoration: BoxDecoration(
                            color: isSelected ? activeBg : kivilo.pillIdleBg,
                            borderRadius: BorderRadius.circular(999),
                            border: isSelected || !dark
                                ? null
                                : Border.all(color: idleBorder, width: 1),
                          ),
                          alignment: Alignment.center,
                          child: hasCount
                              ? Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Text(
                                      widget.labels[i],
                                      maxLines: 1,
                                      softWrap: false,
                                      overflow: TextOverflow.ellipsis,
                                      style: labelStyle,
                                    ),
                                    const SizedBox(width: 6),
                                    Text(
                                      count,
                                      maxLines: 1,
                                      softWrap: false,
                                      style: TextStyle(
                                        color: isSelected
                                            ? activeFg.withValues(
                                                alpha: dark ? 0.58 : 0.72,
                                              )
                                            : kivilo.pillIdleFg.withValues(
                                                alpha: 0.56,
                                              ),
                                        fontSize: 12,
                                        fontWeight: FontWeight.w500,
                                        fontFeatures: const [
                                          FontFeature.tabularFigures(),
                                        ],
                                      ),
                                    ),
                                  ],
                                )
                              : Text(
                                  widget.labels[i],
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: labelStyle,
                                ),
                        ),
                      ),
                    ),
                  ),
                ),
              );
            }(),
          ],
        ],
      ),
    );
  }
}

/// The small pink capitals above a title, e.g. "YOUR NEXT STEP".
class KiviloEyebrow extends StatelessWidget {
  const KiviloEyebrow(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) => Text(
    text.toUpperCase(),
    style: TextStyle(
      color: context.kivilo.accent,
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
    final kivilo = context.kivilo;
    final fill = switch (tone) {
      KiviloTone.info => kivilo.roseBlush,
      KiviloTone.warning => kivilo.amberSoft,
      KiviloTone.error => kivilo.redSoft,
      KiviloTone.success => kivilo.greenSoft,
    };
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: fill,
        borderRadius: BorderRadius.circular(16),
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
    this.primaryAction = false,
    this.extra,
    this.scrollable = true,
  });
  final IconData icon;
  final String title;
  final String body;
  final String? actionLabel;
  final VoidCallback? onAction;
  final bool primaryAction;
  final Widget? extra;
  final bool scrollable;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final children = <Widget>[
      Center(
        child: Container(
          width: 52,
          height: 52,
          decoration: BoxDecoration(
            color: primaryAction ? kivilo.roseBlush : kivilo.surface,
            borderRadius: BorderRadius.circular(16),
          ),
          alignment: Alignment.center,
          child: Icon(
            icon,
            size: 26,
            color: primaryAction ? kivilo.accent : kivilo.inkSecondary,
          ),
        ),
      ),
      const SizedBox(height: 16),
      Text(
        title,
        textAlign: TextAlign.center,
        style: text.titleLarge,
      ),
      if (body.trim().isNotEmpty) ...[
        const SizedBox(height: 8),
        Text(
          body,
          textAlign: TextAlign.center,
          style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
        ),
      ],
      if (actionLabel != null) ...[
        const SizedBox(height: 18),
        if (primaryAction)
          FilledButton(onPressed: onAction, child: Text(actionLabel!))
        else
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
    final kivilo = context.kivilo;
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
          borderRadius: BorderRadius.circular(14),
          child: Ink(
            decoration: BoxDecoration(
              color: enabled ? kivilo.surface : kivilo.hairline,
              borderRadius: BorderRadius.circular(14),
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
                              color: enabled ? kivilo.ink : kivilo.inkSecondary,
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
                    color: enabled ? kivilo.roseBlush : kivilo.surface,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(
                    Icons.keyboard_arrow_down_rounded,
                    color: enabled ? kivilo.accent : kivilo.inkSubtle,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _showOptions(BuildContext context) => showKiviloSelectSheet<T>(
    context: context,
    title: sheetTitle ?? t.chooseLabel(label),
    value: value,
    options: options,
    onSelected: onChanged,
  );
}

/// Opens Kivilo's standard bottom-sheet selector. Used by both full-width form
/// fields and compact header pills so choices behave identically everywhere.
Future<void> showKiviloSelectSheet<T>({
  required BuildContext context,
  required String title,
  required T value,
  required List<KiviloSelectOption<T>> options,
  required ValueChanged<T> onSelected,
}) async {
  final result = await showModalBottomSheet<_KiviloSelection<T>>(
    context: context,
    useSafeArea: true,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (sheetContext) =>
        _KiviloSelectSheet<T>(title: title, value: value, options: options),
  );
  if (result != null && context.mounted) onSelected(result.value);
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
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      constraints: BoxConstraints(
        maxHeight: MediaQuery.sizeOf(context).height * 0.78,
      ),
      decoration: BoxDecoration(
        color: kivilo.canvas,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const SizedBox(height: 10),
          Container(
            width: 38,
            height: 4,
            decoration: BoxDecoration(
              color: kivilo.hairline,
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
                  color: isSelected ? kivilo.roseBlush : kivilo.surface,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                    side: !dark && isSelected
                        ? BorderSide(color: kivilo.accent, width: 1.5)
                        : BorderSide.none,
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
                                ? kivilo.accent
                                : kivilo.inkSecondary,
                          ),
                    title: Text(
                      option.label,
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    subtitle: option.description == null
                        ? null
                        : Text(option.description!),
                    trailing: option.action
                        ? Icon(Icons.chevron_right, color: kivilo.inkSubtle)
                        : AnimatedContainer(
                            duration: MediaQuery.disableAnimationsOf(context)
                                ? Duration.zero
                                : const Duration(milliseconds: 160),
                            width: 24,
                            height: 24,
                            decoration: BoxDecoration(
                              color: isSelected
                                  ? kivilo.ctaBg
                                  : Colors.transparent,
                              shape: BoxShape.circle,
                              border: Border.all(
                                color: isSelected
                                    ? kivilo.ctaBg
                                    : kivilo.inkSubtle,
                              ),
                            ),
                            child: isSelected
                                ? Icon(
                                    Icons.check_rounded,
                                    size: 16,
                                    color: kivilo.ctaFg,
                                  )
                                : null,
                          ),
                    onTap: () {
                      HapticFeedback.selectionClick();
                      Navigator.pop(context, _KiviloSelection<T>(option.value));
                    },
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
    final kivilo = context.kivilo;
    final (label, foreground, background) = switch (status) {
      'COMPLETED' => (t.statusCompleted, kivilo.green, kivilo.greenSoft),
      'REVIEWED' => (t.roomReviewed, kivilo.green, kivilo.greenSoft),
      'AWAITING_SIGNATURE' => (
        t.statusAwaitingSignatures,
        kivilo.amber,
        kivilo.amberSoft,
      ),
      'REVIEW' => (t.roomNeedsReview, kivilo.amber, kivilo.amberSoft),
      // PROCESSING and FAILED are left over from AI drafting; nothing sets them now.
      'CAPTURING' || 'PROCESSING' || 'FAILED' => (
        t.roomCapturing,
        kivilo.accent,
        kivilo.roseBlush,
      ),
      'PENDING' => (t.roomNotStarted, kivilo.inkSecondary, kivilo.surface),
      'REPORTED' => (t.statusReported, kivilo.amber, kivilo.amberSoft),
      'ACKNOWLEDGED' => (t.statusAcknowledged, kivilo.accent, kivilo.roseBlush),
      'SCHEDULED' => (t.statusScheduled, kivilo.accent, kivilo.roseBlush),
      'AWAITING_CONFIRMATION' => (
        t.statusAwaitingConfirmation,
        kivilo.amber,
        kivilo.amberSoft,
      ),
      'RESOLVED' => (t.statusResolved, kivilo.green, kivilo.greenSoft),
      'CLOSED_NO_ACTION' => (t.statusClosed, kivilo.inkSecondary, kivilo.surface),
      _ => (t.statusDraft, kivilo.inkSecondary, kivilo.surface),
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
