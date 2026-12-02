import 'package:flutter/material.dart';

/// Bespoke crisp megaphone icon for Marketing across nav tabs, Home summary
/// cards, and property actions. Rendered as a vector CustomPaint so it never
/// depends on new MaterialIcons font glyphs across OTA patches.
class MarketingIcon extends StatelessWidget {
  const MarketingIcon({
    super.key,
    this.size = 24,
    this.filled = false,
    this.color,
  });

  final double size;
  final bool filled;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final resolved = color ?? IconTheme.of(context).color ?? Colors.black;
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(
        painter: _MegaphonePainter(color: resolved, filled: filled),
      ),
    );
  }
}

class _MegaphonePainter extends CustomPainter {
  const _MegaphonePainter({required this.color, required this.filled});

  final Color color;
  final bool filled;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final strokeWidth = (w * 0.085).clamp(1.5, 2.4);

    // Megaphone body (pointing right with a rounded bell)
    final body = Path()
      ..moveTo(w * 0.16, h * 0.39)
      ..lineTo(w * 0.42, h * 0.37)
      ..lineTo(w * 0.72, h * 0.18)
      ..quadraticBezierTo(w * 0.78, h * 0.15, w * 0.78, h * 0.22)
      ..lineTo(w * 0.78, h * 0.72)
      ..quadraticBezierTo(w * 0.78, h * 0.79, w * 0.72, h * 0.76)
      ..lineTo(w * 0.42, h * 0.57)
      ..lineTo(w * 0.16, h * 0.55)
      ..quadraticBezierTo(w * 0.10, h * 0.55, w * 0.10, h * 0.47)
      ..quadraticBezierTo(w * 0.10, h * 0.39, w * 0.16, h * 0.39)
      ..close();

    // Handle under the megaphone
    final handle = Path()
      ..moveTo(w * 0.24, h * 0.56)
      ..lineTo(w * 0.30, h * 0.80)
      ..quadraticBezierTo(w * 0.31, h * 0.84, w * 0.36, h * 0.83)
      ..lineTo(w * 0.41, h * 0.82)
      ..quadraticBezierTo(w * 0.45, h * 0.81, w * 0.44, h * 0.76)
      ..lineTo(w * 0.39, h * 0.57);

    final strokePaint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    if (filled) {
      final fillPaint = Paint()
        ..color = color
        ..style = PaintingStyle.fill;
      canvas.drawPath(body, fillPaint);
      canvas.drawPath(handle, strokePaint);
    } else {
      canvas.drawPath(body, strokePaint);
      canvas.drawPath(handle, strokePaint);
    }

    // Crisp sound wave arcs on the right
    final wave1 = Path()
      ..moveTo(w * 0.86, h * 0.36)
      ..quadraticBezierTo(w * 0.93, h * 0.47, w * 0.86, h * 0.58);
    canvas.drawPath(wave1, strokePaint);
  }

  @override
  bool shouldRepaint(_MegaphonePainter oldDelegate) =>
      oldDelegate.color != color || oldDelegate.filled != filled;
}
