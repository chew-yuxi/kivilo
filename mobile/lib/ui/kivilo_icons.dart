import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'kivilo_theme.dart';

/// Kivilo Open Door mark: a rounded doorway frame with an angled open door
/// and circular handle dot. Rendered via CustomPaint for OTA font safety.
class KiviloOpenDoorMark extends StatelessWidget {
  const KiviloOpenDoorMark({
    super.key,
    this.size = 34,
    this.outline = false,
    this.color,
    this.doorColor,
  });

  final double size;
  final bool outline;
  final Color? color;
  final Color? doorColor;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    if (outline) {
      final stroke = color ?? kivilo.ink;
      return SizedBox(
        width: size,
        height: size,
        child: CustomPaint(painter: _OpenDoorOutlinePainter(color: stroke)),
      );
    }

    final bg = color ?? kivilo.ctaBg;
    final fg = doorColor ?? Colors.white;
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(size * 0.26),
      ),
      alignment: Alignment.center,
      child: CustomPaint(
        size: Size.square(size * 0.78),
        painter: _OpenDoorFilledPainter(color: fg),
      ),
    );
  }
}

class _OpenDoorFilledPainter extends CustomPainter {
  const _OpenDoorFilledPainter({required this.color});

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final fill = Paint()
      ..color = color
      ..style = PaintingStyle.fill;

    final frame = Path()
      ..fillType = PathFillType.evenOdd
      ..addRRect(
        RRect.fromLTRBAndCorners(
          w * 0.10,
          h * 0.06,
          w * 0.90,
          h * 0.94,
          topLeft: Radius.circular(w * 0.18),
          topRight: Radius.circular(w * 0.18),
          bottomLeft: Radius.circular(w * 0.08),
          bottomRight: Radius.circular(w * 0.08),
        ),
      )
      ..addRRect(
        RRect.fromLTRBAndCorners(
          w * 0.22,
          h * 0.17,
          w * 0.78,
          h * 0.85,
          topLeft: Radius.circular(w * 0.09),
          topRight: Radius.circular(w * 0.09),
          bottomLeft: Radius.circular(w * 0.03),
          bottomRight: Radius.circular(w * 0.03),
        ),
      );
    canvas.drawPath(frame, fill);

    final door = Path()
      ..fillType = PathFillType.evenOdd
      ..moveTo(w * 0.24, h * 0.20)
      ..lineTo(w * 0.56, h * 0.275)
      ..quadraticBezierTo(w * 0.60, h * 0.285, w * 0.60, h * 0.325)
      ..lineTo(w * 0.60, h * 0.74)
      ..quadraticBezierTo(w * 0.60, h * 0.77, w * 0.565, h * 0.775)
      ..lineTo(w * 0.24, h * 0.83)
      ..close()
      ..addOval(
        Rect.fromCircle(
          center: Offset(w * 0.50, h * 0.53),
          radius: w * 0.052,
        ),
      );
    canvas.drawPath(door, fill);
  }

  @override
  bool shouldRepaint(_OpenDoorFilledPainter oldDelegate) =>
      oldDelegate.color != color;
}

class _OpenDoorOutlinePainter extends CustomPainter {
  const _OpenDoorOutlinePainter({required this.color});

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final stroke = (math.min(w, h) * 0.085).clamp(1.3, 2.8);
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    canvas.drawRRect(
      RRect.fromLTRBAndCorners(
        w * 0.14,
        h * 0.10,
        w * 0.86,
        h * 0.90,
        topLeft: Radius.circular(w * 0.14),
        topRight: Radius.circular(w * 0.14),
        bottomLeft: Radius.circular(w * 0.07),
        bottomRight: Radius.circular(w * 0.07),
      ),
      paint,
    );

    final door = Path()
      ..moveTo(w * 0.28, h * 0.15)
      ..lineTo(w * 0.58, h * 0.24)
      ..quadraticBezierTo(w * 0.62, h * 0.255, w * 0.62, h * 0.295)
      ..lineTo(w * 0.62, h * 0.74)
      ..quadraticBezierTo(w * 0.62, h * 0.775, w * 0.58, h * 0.785)
      ..lineTo(w * 0.28, h * 0.85);
    canvas.drawPath(door, paint);

    canvas.drawCircle(
      Offset(w * 0.51, h * 0.52),
      w * 0.048,
      Paint()
        ..color = color
        ..style = PaintingStyle.fill,
    );
  }

  @override
  bool shouldRepaint(_OpenDoorOutlinePainter oldDelegate) =>
      oldDelegate.color != color;
}

/// Crisp vector gear icon (OTA font safe).
class KiviloSettingsIcon extends StatelessWidget {
  const KiviloSettingsIcon({super.key, this.size = 20, this.color});

  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final resolved = color ?? IconTheme.of(context).color ?? context.kivilo.ink;
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(painter: _GearPainter(color: resolved)),
    );
  }
}

class _GearPainter extends CustomPainter {
  const _GearPainter({required this.color});

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final c = Offset(size.width / 2, size.height / 2);
    final r = math.min(size.width, size.height) / 2;
    final stroke = (r * 0.17).clamp(1.4, 2.2);
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    canvas.drawCircle(c, r * 0.28, paint);
    canvas.drawCircle(c, r * 0.62, paint);
    for (var i = 0; i < 8; i++) {
      final angle = i * math.pi / 4;
      final p1 = Offset(
        c.dx + math.cos(angle) * r * 0.64,
        c.dy + math.sin(angle) * r * 0.64,
      );
      final p2 = Offset(
        c.dx + math.cos(angle) * r * 0.84,
        c.dy + math.sin(angle) * r * 0.84,
      );
      canvas.drawLine(p1, p2, paint);
    }
  }

  @override
  bool shouldRepaint(_GearPainter oldDelegate) => oldDelegate.color != color;
}

/// Crisp sun-and-rays icon for Appearance settings (OTA font safe).
class KiviloAppearanceIcon extends StatelessWidget {
  const KiviloAppearanceIcon({super.key, this.size = 20, this.color});

  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final resolved = color ?? IconTheme.of(context).color ?? context.kivilo.ink;
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(painter: _AppearancePainter(color: resolved)),
    );
  }
}

class _AppearancePainter extends CustomPainter {
  const _AppearancePainter({required this.color});

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final c = Offset(size.width / 2, size.height / 2);
    final r = math.min(size.width, size.height) / 2;
    final stroke = (r * 0.17).clamp(1.4, 2.2);
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round;

    canvas.drawCircle(c, r * 0.36, paint);
    for (var i = 0; i < 8; i++) {
      final angle = i * math.pi / 4;
      final p1 = Offset(
        c.dx + math.cos(angle) * r * 0.62,
        c.dy + math.sin(angle) * r * 0.62,
      );
      final p2 = Offset(
        c.dx + math.cos(angle) * r * 0.82,
        c.dy + math.sin(angle) * r * 0.82,
      );
      canvas.drawLine(p1, p2, paint);
    }
  }

  @override
  bool shouldRepaint(_AppearancePainter oldDelegate) =>
      oldDelegate.color != color;
}

/// Crisp two-person team icon (OTA font safe).
class KiviloTeamIcon extends StatelessWidget {
  const KiviloTeamIcon({super.key, this.size = 20, this.color});

  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final resolved = color ?? IconTheme.of(context).color ?? context.kivilo.ink;
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(painter: _TeamPainter(color: resolved)),
    );
  }
}

class _TeamPainter extends CustomPainter {
  const _TeamPainter({required this.color});

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final stroke = (math.min(w, h) * 0.085).clamp(1.4, 2.2);
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    canvas.drawCircle(Offset(w * 0.40, h * 0.35), w * 0.13, paint);
    final front = Path()
      ..moveTo(w * 0.16, h * 0.80)
      ..quadraticBezierTo(w * 0.22, h * 0.58, w * 0.40, h * 0.58)
      ..quadraticBezierTo(w * 0.58, h * 0.58, w * 0.64, h * 0.80);
    canvas.drawPath(front, paint);

    canvas.drawCircle(Offset(w * 0.71, h * 0.40), w * 0.095, paint);
    final back = Path()
      ..moveTo(w * 0.69, h * 0.60)
      ..quadraticBezierTo(w * 0.81, h * 0.62, w * 0.86, h * 0.80);
    canvas.drawPath(back, paint);
  }

  @override
  bool shouldRepaint(_TeamPainter oldDelegate) => oldDelegate.color != color;
}

/// Crisp billing card icon (OTA font safe).
class KiviloBillingIcon extends StatelessWidget {
  const KiviloBillingIcon({super.key, this.size = 20, this.color});

  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final resolved = color ?? IconTheme.of(context).color ?? context.kivilo.ink;
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(painter: _BillingPainter(color: resolved)),
    );
  }
}

class _BillingPainter extends CustomPainter {
  const _BillingPainter({required this.color});

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final stroke = (math.min(w, h) * 0.085).clamp(1.4, 2.2);
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    canvas.drawRRect(
      RRect.fromLTRBR(
        w * 0.12,
        h * 0.22,
        w * 0.88,
        h * 0.78,
        Radius.circular(w * 0.12),
      ),
      paint,
    );
    canvas.drawLine(Offset(w * 0.12, h * 0.42), Offset(w * 0.88, h * 0.42), paint);
    canvas.drawLine(Offset(w * 0.28, h * 0.62), Offset(w * 0.48, h * 0.62), paint);
  }

  @override
  bool shouldRepaint(_BillingPainter oldDelegate) => oldDelegate.color != color;
}

/// Crisp globe icon for Language & Regions (OTA font safe).
class KiviloLanguageIcon extends StatelessWidget {
  const KiviloLanguageIcon({super.key, this.size = 20, this.color});

  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final resolved = color ?? IconTheme.of(context).color ?? context.kivilo.ink;
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(painter: _GlobePainter(color: resolved)),
    );
  }
}

class _GlobePainter extends CustomPainter {
  const _GlobePainter({required this.color});

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final c = Offset(size.width / 2, size.height / 2);
    final r = math.min(size.width, size.height) * 0.39;
    final stroke = (r * 0.21).clamp(1.4, 2.2);
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round;

    canvas.drawCircle(c, r, paint);
    canvas.drawLine(Offset(c.dx - r, c.dy), Offset(c.dx + r, c.dy), paint);
    canvas.drawOval(
      Rect.fromCenter(center: c, width: r * 0.96, height: r * 2),
      paint,
    );
  }

  @override
  bool shouldRepaint(_GlobePainter oldDelegate) => oldDelegate.color != color;
}

/// Crisp vector WhatsApp speech bubble + handset icon (OTA font safe).
class KiviloWhatsAppIcon extends StatelessWidget {
  const KiviloWhatsAppIcon({super.key, this.size = 18, this.color});

  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final resolved = color ?? IconTheme.of(context).color ?? context.kivilo.ink;
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(painter: _WhatsAppPainter(color: resolved)),
    );
  }
}

class _WhatsAppPainter extends CustomPainter {
  const _WhatsAppPainter({required this.color});

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final stroke = (math.min(w, h) * 0.09).clamp(1.35, 2.3);
    final outline = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    // Outer speech bubble with lower-left tail.
    final center = Offset(w * 0.52, h * 0.48);
    final radius = math.min(w, h) * 0.39;
    final bubble = Path();
    // Sweep counter-clockwise from 125 deg around to 155 deg, leaving a ~30 deg
    // lower-left gap for the WhatsApp speech tail.
    const startAngle = 2.18; // ~125 deg (bottom-left)
    const sweepAngle = -5.76; // ~330 deg counter-clockwise to ~155 deg
    bubble.addArc(
      Rect.fromCircle(center: center, radius: radius),
      startAngle,
      sweepAngle,
    );
    bubble.lineTo(w * 0.14, h * 0.85);
    bubble.close();
    canvas.drawPath(bubble, outline);

    // Inner telephone handset silhouette.
    final handset = Paint()
      ..color = color
      ..style = PaintingStyle.fill;
    final phone = Path()
      ..moveTo(w * 0.41, h * 0.33)
      ..quadraticBezierTo(w * 0.43, h * 0.31, w * 0.46, h * 0.34)
      ..lineTo(w * 0.49, h * 0.39)
      ..quadraticBezierTo(w * 0.50, h * 0.41, w * 0.48, h * 0.43)
      ..lineTo(w * 0.46, h * 0.45)
      ..quadraticBezierTo(w * 0.48, h * 0.51, w * 0.54, h * 0.55)
      ..lineTo(w * 0.56, h * 0.53)
      ..quadraticBezierTo(w * 0.58, h * 0.51, w * 0.61, h * 0.52)
      ..lineTo(w * 0.66, h * 0.55)
      ..quadraticBezierTo(w * 0.69, h * 0.57, w * 0.67, h * 0.60)
      ..quadraticBezierTo(w * 0.64, h * 0.65, w * 0.57, h * 0.64)
      ..quadraticBezierTo(w * 0.46, h * 0.61, w * 0.39, h * 0.50)
      ..quadraticBezierTo(w * 0.34, h * 0.41, w * 0.41, h * 0.33)
      ..close();
    canvas.drawPath(phone, handset);
  }

  @override
  bool shouldRepaint(_WhatsAppPainter oldDelegate) =>
      oldDelegate.color != color;
}

/// Crisp overlapping-sheets copy icon (OTA font safe, avoids unbundled glyph).
class KiviloCopyIcon extends StatelessWidget {
  const KiviloCopyIcon({super.key, this.size = 18, this.color});

  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final resolved = color ?? IconTheme.of(context).color ?? context.kivilo.ink;
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(painter: _CopyPainter(color: resolved)),
    );
  }
}

class _CopyPainter extends CustomPainter {
  const _CopyPainter({required this.color});

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final stroke = (math.min(w, h) * 0.09).clamp(1.35, 2.2);
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    // Front sheet.
    canvas.drawRRect(
      RRect.fromLTRBR(
        w * 0.34,
        h * 0.32,
        w * 0.84,
        h * 0.86,
        Radius.circular(w * 0.10),
      ),
      paint,
    );
    // Back sheet peeking out top-left.
    final back = Path()
      ..moveTo(w * 0.64, h * 0.32)
      ..lineTo(w * 0.64, h * 0.22)
      ..quadraticBezierTo(w * 0.64, h * 0.14, w * 0.56, h * 0.14)
      ..lineTo(w * 0.24, h * 0.14)
      ..quadraticBezierTo(w * 0.16, h * 0.14, w * 0.16, h * 0.22)
      ..lineTo(w * 0.16, h * 0.62)
      ..quadraticBezierTo(w * 0.16, h * 0.70, w * 0.24, h * 0.70)
      ..lineTo(w * 0.34, h * 0.70);
    canvas.drawPath(back, paint);
  }

  @override
  bool shouldRepaint(_CopyPainter oldDelegate) => oldDelegate.color != color;
}

/// Crisp gift box icon for referrals (OTA font safe, avoids unbundled glyph).
class KiviloGiftIcon extends StatelessWidget {
  const KiviloGiftIcon({super.key, this.size = 20, this.color});

  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final resolved = color ?? IconTheme.of(context).color ?? context.kivilo.ink;
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(painter: _GiftPainter(color: resolved)),
    );
  }
}

class _GiftPainter extends CustomPainter {
  const _GiftPainter({required this.color});

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final stroke = (math.min(w, h) * 0.085).clamp(1.35, 2.2);
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    // Lid.
    canvas.drawRRect(
      RRect.fromLTRBR(
        w * 0.14,
        h * 0.34,
        w * 0.86,
        h * 0.50,
        Radius.circular(w * 0.07),
      ),
      paint,
    );
    // Box base.
    canvas.drawRRect(
      RRect.fromLTRBR(
        w * 0.20,
        h * 0.50,
        w * 0.80,
        h * 0.86,
        Radius.circular(w * 0.07),
      ),
      paint,
    );
    // Vertical ribbon.
    canvas.drawLine(Offset(w * 0.50, h * 0.34), Offset(w * 0.50, h * 0.86), paint);
    // Bow loops.
    final leftBow = Path()
      ..moveTo(w * 0.50, h * 0.34)
      ..cubicTo(w * 0.42, h * 0.16, w * 0.24, h * 0.18, w * 0.29, h * 0.30)
      ..quadraticBezierTo(w * 0.34, h * 0.34, w * 0.50, h * 0.34);
    final rightBow = Path()
      ..moveTo(w * 0.50, h * 0.34)
      ..cubicTo(w * 0.58, h * 0.16, w * 0.76, h * 0.18, w * 0.71, h * 0.30)
      ..quadraticBezierTo(w * 0.66, h * 0.34, w * 0.50, h * 0.34);
    canvas.drawPath(leftBow, paint);
    canvas.drawPath(rightBow, paint);
  }

  @override
  bool shouldRepaint(_GiftPainter oldDelegate) => oldDelegate.color != color;
}
