import 'dart:math' as math;

import 'package:flutter/material.dart';

/// Bespoke crisp search magnifier icon for top-bar instant search. Rendered via
/// CustomPaint so it never introduces new MaterialIcons font glyphs on OTA builds.
class SearchIcon extends StatelessWidget {
  const SearchIcon({
    super.key,
    this.size = 22,
    this.color,
    this.strokeWidth,
  });

  final double size;
  final Color? color;
  final double? strokeWidth;

  @override
  Widget build(BuildContext context) {
    final resolved = color ?? IconTheme.of(context).color ?? Colors.black;
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(
        painter: _SearchPainter(color: resolved, strokeWidth: strokeWidth),
      ),
    );
  }
}

class _SearchPainter extends CustomPainter {
  const _SearchPainter({required this.color, this.strokeWidth});

  final Color color;
  final double? strokeWidth;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final dim = math.min(w, h);
    final stroke = (strokeWidth ?? dim * 0.095).clamp(1.6, 2.5);
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    final center = Offset(w * 0.43, h * 0.43);
    final radius = dim * 0.285;
    canvas.drawCircle(center, radius, paint);

    const cos45 = 0.70710678;
    final handleStart = Offset(
      center.dx + radius * cos45,
      center.dy + radius * cos45,
    );
    final handleEnd = Offset(w * 0.85, h * 0.85);
    canvas.drawLine(handleStart, handleEnd, paint);
  }

  @override
  bool shouldRepaint(_SearchPainter oldDelegate) =>
      oldDelegate.color != color || oldDelegate.strokeWidth != strokeWidth;
}
