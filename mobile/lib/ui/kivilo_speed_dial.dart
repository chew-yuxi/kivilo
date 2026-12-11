import 'dart:math' as math;
import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../l10n/l10n.dart';
import 'kivilo_theme.dart';
import 'search_icon.dart';

/// Unified floating search pill and morphing `+` / `x` speed-dial overlay rising
/// smoothly from the lower-right thumb zone without any fog vignette band.
class KiviloFloatingSpeedDial extends StatefulWidget {
  const KiviloFloatingSpeedDial({
    super.key,
    required this.open,
    required this.query,
    required this.verifyNeedsYou,
    this.leftInset = 0,
    required this.onSearchTap,
    required this.onClearSearch,
    required this.onToggleOpen,
    required this.onDismiss,
    required this.onAddProperty,
    required this.onCheckIn,
    required this.onStage,
    required this.onCheckOut,
    this.onClientCheck,
    this.onLogRepair,
  });

  final bool open;
  final String query;
  final int verifyNeedsYou;
  final double leftInset;
  final VoidCallback onSearchTap;
  final VoidCallback onClearSearch;
  final VoidCallback onToggleOpen;
  final VoidCallback onDismiss;
  final VoidCallback onAddProperty;
  final VoidCallback onCheckIn;
  final VoidCallback onStage;
  final VoidCallback onCheckOut;

  /// Null when client checks are off for this agent.
  final VoidCallback? onClientCheck;
  final VoidCallback? onLogRepair;

  @override
  State<KiviloFloatingSpeedDial> createState() =>
      _KiviloFloatingSpeedDialState();
}

class _KiviloFloatingSpeedDialState extends State<KiviloFloatingSpeedDial>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 340),
    reverseDuration: const Duration(milliseconds: 210),
    value: widget.open ? 1.0 : 0.0,
  );

  @override
  void didUpdateWidget(covariant KiviloFloatingSpeedDial oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.open == oldWidget.open) return;
    if (MediaQuery.disableAnimationsOf(context)) {
      _controller.value = widget.open ? 1.0 : 0.0;
    } else if (widget.open) {
      _controller.forward();
    } else {
      _controller.reverse();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _handleFabTap() {
    if (widget.open) {
      HapticFeedback.selectionClick();
      widget.onDismiss();
    } else {
      HapticFeedback.lightImpact();
      widget.onToggleOpen();
    }
  }

  void _runAction(VoidCallback action) {
    HapticFeedback.selectionClick();
    action();
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final hasQuery = widget.query.trim().isNotEmpty;
    final items = [
      (
        label: 'Add property',
        icon: Icons.add_home_work_outlined,
        badgeCount: 0,
        onTap: widget.onAddProperty,
      ),
      (
        label: 'Start check-in',
        icon: Icons.login_outlined,
        badgeCount: 0,
        onTap: widget.onCheckIn,
      ),
      (
        label: 'Stage photo',
        icon: Icons.photo_camera_outlined,
        badgeCount: 0,
        onTap: widget.onStage,
      ),
      (
        label: 'Start check-out',
        icon: Icons.logout_outlined,
        badgeCount: 0,
        onTap: widget.onCheckOut,
      ),
      if (widget.onClientCheck != null)
        (
          label: 'Client check',
          icon: Icons.verified_outlined,
          badgeCount: widget.verifyNeedsYou,
          onTap: widget.onClientCheck!,
        ),
      if (widget.onLogRepair != null)
        (
          label: 'Log repair',
          icon: Icons.build_outlined,
          badgeCount: 0,
          onTap: widget.onLogRepair!,
        ),
    ];

    final pillBorderColor = dark
        ? Colors.white.withValues(alpha: 0.04)
        : Colors.black.withValues(alpha: 0.04);
    final pillShadow = [
      BoxShadow(
        color: Colors.black.withValues(alpha: dark ? 0.45 : 0.08),
        blurRadius: 18,
        offset: const Offset(0, 6),
      ),
    ];

    return AnimatedBuilder(
      animation: _controller,
      builder: (context, _) {
        final progress = _controller.value;
        final isClosing = _controller.status == AnimationStatus.reverse;
        final overlayVisible = progress > 0.001;
        final rawSigma = 10.0 * Curves.easeOutCubic.transform(progress);
        // Step-quantized blur cuts shader churn while preserving live backdrop refraction.
        final sigma = (rawSigma / 2.5).round() * 2.5;
        final scrimColor = kivilo.scrim.withValues(
          alpha: (kivilo.scrim.a * Curves.easeOut.transform(progress))
              .clamp(0.0, 1.0),
        );
        final searchFade =
            (1.0 -
                    Curves.easeOut.transform(
                      (progress * 1.45).clamp(0.0, 1.0),
                    ))
                .clamp(0.0, 1.0);
        final searchScale = 1.0 - 0.04 * Curves.easeOut.transform(progress);
        final hideSearch = widget.open || progress > 0.15;

        final rotT =
            (isClosing
                    ? Curves.easeInCubic.transform(progress)
                    : Curves.easeOutBack.transform(progress))
                .clamp(0.0, 1.15);
        final colorT =
            Curves.easeOutCubic.transform(progress).clamp(0.0, 1.0);
        final fabBg = Color.lerp(
          kivilo.ctaBg,
          dark ? Colors.white : kivilo.ink,
          colorT,
        )!;
        final fabFg = Color.lerp(
          kivilo.ctaFg,
          dark ? Colors.black : Colors.white,
          colorT,
        )!;

        return Stack(
          fit: StackFit.expand,
          children: [
            if (overlayVisible)
              Positioned.fill(
                child: IgnorePointer(
                  ignoring: !widget.open && progress < 0.1,
                  child: GestureDetector(
                    onTap: () {
                      HapticFeedback.selectionClick();
                      widget.onDismiss();
                    },
                    behavior: HitTestBehavior.opaque,
                    child: ClipRect(
                      child: sigma > 0.05
                          ? BackdropFilter(
                              filter: ImageFilter.blur(
                                sigmaX: sigma,
                                sigmaY: sigma,
                              ),
                              child: ColoredBox(color: scrimColor),
                            )
                          : ColoredBox(color: scrimColor),
                    ),
                  ),
                ),
              ),
            if (overlayVisible)
              Positioned(
                left: widget.leftInset,
                right: 0,
                bottom: 0,
                top: 0,
                child: SafeArea(
                  top: false,
                  child: Align(
                    alignment: Alignment.bottomCenter,
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 640),
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(16, 16, 16, 88),
                        child: IgnorePointer(
                          ignoring: !widget.open && progress < 0.35,
                          child: Align(
                            alignment: Alignment.bottomRight,
                            child: SingleChildScrollView(
                              reverse: true,
                              clipBehavior: Clip.none,
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  for (var i = 0; i < items.length; i++) ...[
                                    Builder(
                                      builder: (context) {
                                        final item = items[i];
                                        final reverseIndex =
                                            (items.length - 1) - i;
                                        final start = (reverseIndex * 0.08)
                                            .clamp(0.0, 0.32);
                                        final end = (start + 0.65).clamp(
                                          0.0,
                                          1.0,
                                        );
                                        final rawT =
                                            ((progress - start) /
                                                    (end - start))
                                                .clamp(0.0, 1.0);
                                        final rowT =
                                            (isClosing
                                                    ? Curves.easeInCubic
                                                    : Curves.easeOutBack)
                                                .transform(rawT);
                                        final opacity = rawT.clamp(0.0, 1.0);
                                        final offsetY =
                                            (1.0 - rowT) *
                                            (26.0 + reverseIndex * 10.0);
                                        final scale = (0.78 + 0.22 * rowT)
                                            .clamp(0.01, 1.15);
                                        return Opacity(
                                          opacity: opacity,
                                          child: Transform.translate(
                                            offset: Offset(0, offsetY),
                                            child: Transform.scale(
                                              scale: scale,
                                              alignment: Alignment.centerRight,
                                              child: _SpeedDialRow(
                                                label: item.label,
                                                icon: item.icon,
                                                badgeCount: item.badgeCount,
                                                onTap: () =>
                                                    _runAction(item.onTap),
                                              ),
                                            ),
                                          ),
                                        );
                                      },
                                    ),
                                    const SizedBox(height: 18),
                                  ],
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            Positioned(
              left: widget.leftInset,
              right: 0,
              bottom: 0,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [
                      kivilo.canvas.withValues(alpha: 0.0),
                      kivilo.canvas.withValues(alpha: 0.90),
                      kivilo.canvas,
                    ],
                    stops: const [0.0, 0.32, 0.68],
                  ),
                ),
                child: SafeArea(
                  top: false,
                  child: Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 640),
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
                        child: Row(
                          children: [
                            Expanded(
                              child: IgnorePointer(
                                ignoring: hideSearch,
                                child: ExcludeSemantics(
                                  excluding: hideSearch,
                                  child: Opacity(
                                    opacity: searchFade,
                                    child: Transform.scale(
                                      scale: searchScale,
                                      child: Semantics(
                                        button: true,
                                        label: hasQuery
                                            ? widget.query
                                            : t.searchProperties,
                                        excludeSemantics: !hasQuery,
                                        child: Container(
                                          decoration: BoxDecoration(
                                            color: dark
                                                ? kivilo.surfaceRaised
                                                : kivilo.surface,
                                            borderRadius: BorderRadius.circular(
                                              999,
                                            ),
                                            border: Border.all(
                                              color: pillBorderColor,
                                              width: 1,
                                            ),
                                            boxShadow: pillShadow,
                                          ),
                                          child: Material(
                                            color: Colors.transparent,
                                            borderRadius: BorderRadius.circular(
                                              999,
                                            ),
                                            clipBehavior: Clip.antiAlias,
                                            child: InkWell(
                                              onTap: () {
                                                HapticFeedback.selectionClick();
                                                widget.onSearchTap();
                                              },
                                              child: SizedBox(
                                                height: 54,
                                                child: Padding(
                                                  padding: EdgeInsets.fromLTRB(
                                                    18,
                                                    0,
                                                    hasQuery ? 8 : 18,
                                                    0,
                                                  ),
                                                  child: Row(
                                                    children: [
                                                      SearchIcon(
                                                        size: 20,
                                                        color: hasQuery
                                                            ? kivilo.ink
                                                            : kivilo
                                                                  .inkSecondary,
                                                      ),
                                                      const SizedBox(width: 11),
                                                      Expanded(
                                                        child: Text(
                                                          hasQuery
                                                              ? widget.query
                                                              : 'Search Kivilo',
                                                          maxLines: 1,
                                                          overflow: TextOverflow
                                                              .ellipsis,
                                                          style: TextStyle(
                                                            color: hasQuery
                                                                ? kivilo.ink
                                                                : kivilo
                                                                      .inkSecondary,
                                                            fontSize: 16,
                                                            fontWeight:
                                                                FontWeight.w500,
                                                            letterSpacing:
                                                                -0.15,
                                                          ),
                                                        ),
                                                      ),
                                                      if (hasQuery)
                                                        IconButton(
                                                          tooltip: t
                                                              .inspectionsClearSearch,
                                                          onPressed: () {
                                                            HapticFeedback.selectionClick();
                                                            widget
                                                                .onClearSearch();
                                                          },
                                                          icon: Icon(
                                                            Icons.close,
                                                            size: 20,
                                                            color: kivilo
                                                                .inkSecondary,
                                                          ),
                                                        ),
                                                    ],
                                                  ),
                                                ),
                                              ),
                                            ),
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 12),
                            _PressScale(
                              child: Semantics(
                                button: true,
                                label: widget.open
                                    ? 'Close quick actions'
                                    : 'Quick actions',
                                child: Material(
                                  color: fabBg,
                                  shape: const CircleBorder(),
                                  clipBehavior: Clip.antiAlias,
                                  elevation: 0,
                                  child: InkWell(
                                    onTap: _handleFabTap,
                                    child: SizedBox(
                                      width: 54,
                                      height: 54,
                                      child: Center(
                                        child: Transform.rotate(
                                          angle: rotT * (math.pi / 4),
                                          child: Icon(
                                            Icons.add,
                                            size: 26,
                                            color: fabFg,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}

class _SpeedDialRow extends StatelessWidget {
  const _SpeedDialRow({
    required this.label,
    required this.icon,
    required this.badgeCount,
    required this.onTap,
  });

  final String label;
  final IconData icon;
  final int badgeCount;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return _PressScale(
      child: Semantics(
        button: true,
        label: label,
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            onTap: onTap,
            borderRadius: BorderRadius.circular(999),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Flexible(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 8,
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Flexible(
                          child: Text(
                            label,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            textAlign: TextAlign.end,
                            style: TextStyle(
                              color: kivilo.ink,
                              fontSize: 20,
                              fontWeight: FontWeight.w600,
                              letterSpacing: -0.3,
                            ),
                          ),
                        ),
                        if (badgeCount > 0) ...[
                          const SizedBox(width: 8),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 3,
                            ),
                            decoration: BoxDecoration(
                              color: kivilo.ctaBg,
                              borderRadius: BorderRadius.circular(99),
                            ),
                            child: Text(
                              '$badgeCount',
                              style: Theme.of(context).textTheme.labelMedium
                                  ?.copyWith(
                                    color: kivilo.ctaFg,
                                    fontWeight: FontWeight.w700,
                                  ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Container(
                  width: 56,
                  height: 56,
                  decoration: BoxDecoration(
                    color: kivilo.ctaBg,
                    shape: BoxShape.circle,
                  ),
                  alignment: Alignment.center,
                  child: Icon(icon, size: 24, color: kivilo.ctaFg),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _PressScale extends StatefulWidget {
  const _PressScale({required this.child});

  final Widget child;

  @override
  State<_PressScale> createState() => _PressScaleState();
}

class _PressScaleState extends State<_PressScale> {
  bool _down = false;

  @override
  Widget build(BuildContext context) {
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    return Listener(
      onPointerDown: (_) => setState(() => _down = true),
      onPointerUp: (_) => setState(() => _down = false),
      onPointerCancel: (_) => setState(() => _down = false),
      child: AnimatedScale(
        scale: _down ? 0.94 : 1.0,
        duration: reduceMotion
            ? Duration.zero
            : const Duration(milliseconds: 90),
        curve: Curves.easeOut,
        child: widget.child,
      ),
    );
  }
}
