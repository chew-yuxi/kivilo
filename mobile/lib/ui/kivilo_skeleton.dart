import 'package:flutter/material.dart';

import 'kivilo_layout.dart';
import 'kivilo_theme.dart';

/// Calm structural placeholder matching the theme surface palette.
class KiviloSkeletonBox extends StatelessWidget {
  const KiviloSkeletonBox({
    super.key,
    this.width,
    required this.height,
    this.radius = 12,
    this.raised = false,
  });

  final double? width;
  final double height;
  final double radius;
  final bool raised;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return Container(
      width: width,
      height: height,
      decoration: BoxDecoration(
        color: raised ? kivilo.surfaceRaised : kivilo.surface,
        borderRadius: BorderRadius.circular(radius),
      ),
    );
  }
}

/// Structural placeholder matching Home's Up next carousel and Portfolio rows.
class KiviloHomeSkeleton extends StatelessWidget {
  const KiviloHomeSkeleton({super.key});

  @override
  Widget build(BuildContext context) => ListView(
    physics: const NeverScrollableScrollPhysics(),
    padding: kiviloScreenPadding,
    children: const [
      SizedBox(height: 8),
      KiviloSkeletonBox(width: 112, height: 24, radius: 8),
      SizedBox(height: 10),
      KiviloSkeletonBox(width: 220, height: 14, radius: 6),
      SizedBox(height: 14),
      KiviloSkeletonBox(height: 112, radius: 18),
      SizedBox(height: 26),
      KiviloSkeletonBox(width: 96, height: 20, radius: 8),
      SizedBox(height: 12),
      SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        physics: NeverScrollableScrollPhysics(),
        child: Row(
          children: [
            KiviloSkeletonBox(width: 68, height: 36, radius: 99),
            SizedBox(width: 8),
            KiviloSkeletonBox(width: 108, height: 36, radius: 99),
            SizedBox(width: 8),
            KiviloSkeletonBox(width: 108, height: 36, radius: 99),
          ],
        ),
      ),
      SizedBox(height: 16),
      KiviloSkeletonBox(height: 84, radius: 18),
      SizedBox(height: 12),
      KiviloSkeletonBox(height: 84, radius: 18),
      SizedBox(height: 12),
      KiviloSkeletonBox(height: 84, radius: 18),
    ],
  );
}

/// Structural placeholder matching PropertyScreen's pinned pill strip + cards.
class KiviloPropertySkeleton extends StatelessWidget {
  const KiviloPropertySkeleton({super.key});

  @override
  Widget build(BuildContext context) => ListView(
    physics: const NeverScrollableScrollPhysics(),
    padding: kiviloScreenPadding,
    children: const [
      SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        physics: NeverScrollableScrollPhysics(),
        child: Row(
          children: [
            KiviloSkeletonBox(width: 90, height: 34, radius: 99),
            SizedBox(width: 8),
            KiviloSkeletonBox(width: 82, height: 34, radius: 99),
            SizedBox(width: 8),
            KiviloSkeletonBox(width: 112, height: 34, radius: 99),
          ],
        ),
      ),
      SizedBox(height: 18),
      KiviloSkeletonBox(width: 240, height: 26, radius: 8),
      SizedBox(height: 10),
      KiviloSkeletonBox(width: 180, height: 14, radius: 6),
      SizedBox(height: 18),
      KiviloSkeletonBox(height: 124, radius: 20),
      SizedBox(height: 18),
      KiviloSkeletonBox(height: 140, radius: 20),
    ],
  );
}

/// Compact embedded placeholder for TenancyScreen inside PropertyScreen so More jumps less.
class KiviloEmbeddedTenancySkeleton extends StatelessWidget {
  const KiviloEmbeddedTenancySkeleton({super.key});

  @override
  Widget build(BuildContext context) => const Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      KiviloSkeletonBox(width: 140, height: 18, radius: 6),
      SizedBox(height: 12),
      KiviloSkeletonBox(height: 76, radius: 18),
      SizedBox(height: 18),
      KiviloSkeletonBox(width: 120, height: 18, radius: 6),
      SizedBox(height: 12),
      KiviloSkeletonBox(height: 88, radius: 18),
    ],
  );
}

/// Generic card-list placeholder for Hub, Support, Studio, and History screens.
class KiviloListSkeleton extends StatelessWidget {
  const KiviloListSkeleton({super.key, this.rows = 4});

  final int rows;

  @override
  Widget build(BuildContext context) => ListView(
    shrinkWrap: true,
    physics: const NeverScrollableScrollPhysics(),
    padding: kiviloScreenPadding,
    children: [
      const KiviloSkeletonBox(width: 160, height: 22, radius: 8),
      const SizedBox(height: 10),
      const KiviloSkeletonBox(width: 240, height: 14, radius: 6),
      const SizedBox(height: 18),
      for (var i = 0; i < rows; i++) ...[
        const KiviloSkeletonBox(height: 88, radius: 18),
        if (i < rows - 1) const SizedBox(height: 12),
      ],
    ],
  );
}
