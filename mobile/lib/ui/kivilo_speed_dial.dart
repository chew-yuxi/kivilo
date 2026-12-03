import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import 'kivilo_theme.dart';
import 'search_icon.dart';

/// Persistent floating bottom bar pairing a search stadium pill with a circular
/// primary `+` trigger in the thumb zone.
class KiviloBottomThumbBar extends StatelessWidget {
  const KiviloBottomThumbBar({
    super.key,
    required this.query,
    required this.onSearchTap,
    required this.onClearSearch,
    required this.onAddTap,
  });

  final String query;
  final VoidCallback onSearchTap;
  final VoidCallback onClearSearch;
  final VoidCallback onAddTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final hasQuery = query.trim().isNotEmpty;
    return Container(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.bottomCenter,
          end: Alignment.topCenter,
          stops: const [0, 0.56, 0.84, 1],
          colors: [
            kivilo.canvas,
            kivilo.canvas,
            kivilo.canvas.withValues(alpha: 0.82),
            kivilo.canvas.withValues(alpha: 0),
          ],
        ),
      ),
      child: SafeArea(
        top: false,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 640),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 24, 16, 14),
              child: Row(
                children: [
                  Expanded(
                    child: Semantics(
                      button: true,
                      label: hasQuery ? query : t.searchProperties,
                      excludeSemantics: !hasQuery,
                      child: Material(
                        color: Colors.transparent,
                        child: InkWell(
                          onTap: onSearchTap,
                          borderRadius: BorderRadius.circular(999),
                          child: Container(
                            height: 50,
                            padding: EdgeInsets.fromLTRB(
                              18,
                              0,
                              hasQuery ? 6 : 18,
                              0,
                            ),
                            decoration: BoxDecoration(
                              color: kivilo.surface,
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Row(
                              children: [
                                SearchIcon(
                                  size: 18,
                                  color: hasQuery
                                      ? kivilo.ink
                                      : kivilo.inkSecondary,
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Text(
                                    hasQuery ? query : 'Search Kivilo',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      color: hasQuery
                                          ? kivilo.ink
                                          : kivilo.inkSecondary,
                                      fontSize: 15.5,
                                      fontWeight: FontWeight.w500,
                                    ),
                                  ),
                                ),
                                if (hasQuery)
                                  IconButton(
                                    tooltip: t.inspectionsClearSearch,
                                    onPressed: onClearSearch,
                                    icon: Icon(
                                      Icons.close,
                                      size: 18,
                                      color: kivilo.inkSecondary,
                                    ),
                                  ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Semantics(
                    button: true,
                    label: 'Quick actions',
                    child: Material(
                      color: kivilo.ctaBg,
                      shape: const CircleBorder(),
                      clipBehavior: Clip.antiAlias,
                      child: InkWell(
                        onTap: onAddTap,
                        child: SizedBox(
                          width: 50,
                          height: 50,
                          child: Center(
                            child: Icon(
                              Icons.add,
                              size: 24,
                              color: kivilo.ctaFg,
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
    );
  }
}

/// Frosted overlay speed-dial rising from the bottom-right `+` button.
class KiviloSpeedDialOverlay extends StatelessWidget {
  const KiviloSpeedDialOverlay({
    super.key,
    required this.dueDiligence,
    required this.verifyNeedsYou,
    required this.onDismiss,
    required this.onAddProperty,
    required this.onCheckIn,
    required this.onStage,
    required this.onVerifyOrCheckOut,
  });

  final bool dueDiligence;
  final int verifyNeedsYou;
  final VoidCallback onDismiss;
  final VoidCallback onAddProperty;
  final VoidCallback onCheckIn;
  final VoidCallback onStage;
  final VoidCallback onVerifyOrCheckOut;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final items = [
      (
        label: 'Add property',
        icon: Icons.add_home_work_outlined,
        badgeCount: 0,
        onTap: onAddProperty,
      ),
      (
        label: 'Start check-in',
        icon: Icons.login_outlined,
        badgeCount: 0,
        onTap: onCheckIn,
      ),
      (
        label: 'Stage photo',
        icon: Icons.photo_camera_outlined,
        badgeCount: 0,
        onTap: onStage,
      ),
      if (dueDiligence)
        (
          label: 'Client check',
          icon: Icons.verified_outlined,
          badgeCount: verifyNeedsYou,
          onTap: onVerifyOrCheckOut,
        )
      else
        (
          label: 'Start check-out',
          icon: Icons.logout_outlined,
          badgeCount: 0,
          onTap: onVerifyOrCheckOut,
        ),
    ];

    return Stack(
      children: [
        Positioned.fill(
          child: GestureDetector(
            onTap: onDismiss,
            behavior: HitTestBehavior.opaque,
            child: ClipRect(
              child: BackdropFilter(
                filter: ImageFilter.blur(sigmaX: 8, sigmaY: 8),
                child: ColoredBox(color: kivilo.scrim),
              ),
            ),
          ),
        ),
        Positioned(
          left: 16,
          right: 16,
          bottom: 0,
          child: SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.only(bottom: 14),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    for (final item in items) ...[
                      _SpeedDialRow(
                        label: item.label,
                        icon: item.icon,
                        badgeCount: item.badgeCount,
                        onTap: item.onTap,
                      ),
                      const SizedBox(height: 16),
                    ],
                    Semantics(
                      button: true,
                      label: 'Close quick actions',
                      child: Material(
                        color: kivilo.pillActiveBg,
                        shape: const CircleBorder(),
                        clipBehavior: Clip.antiAlias,
                        child: InkWell(
                          onTap: onDismiss,
                          child: SizedBox(
                            width: 50,
                            height: 50,
                            child: Center(
                              child: Icon(
                                Icons.close,
                                size: 22,
                                color: kivilo.pillActiveFg,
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
      ],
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
    return Semantics(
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
                    horizontal: 6,
                    vertical: 6,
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
                            fontSize: 18.5,
                            fontWeight: FontWeight.w600,
                            letterSpacing: -0.25,
                          ),
                        ),
                      ),
                      if (badgeCount > 0) ...[
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 7,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: kivilo.ctaBg,
                            borderRadius: BorderRadius.circular(99),
                          ),
                          child: Text(
                            '$badgeCount',
                            style: TextStyle(
                              color: kivilo.ctaFg,
                              fontSize: 11.5,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Container(
                width: 50,
                height: 50,
                decoration: BoxDecoration(
                  color: kivilo.ctaBg,
                  shape: BoxShape.circle,
                ),
                alignment: Alignment.center,
                child: Icon(icon, size: 22, color: kivilo.ctaFg),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
