import 'package:flutter/material.dart';

/// Vertical modal presentation for creation flows and formal signing steps.
Route<T> kiviloModalRoute<T>(WidgetBuilder builder) =>
    MaterialPageRoute<T>(fullscreenDialog: true, builder: builder);

/// Smooth dark-backdrop transition for full-screen media viewers and editors.
Route<T> kiviloMediaRoute<T>(WidgetBuilder builder) => PageRouteBuilder<T>(
  opaque: true,
  transitionDuration: const Duration(milliseconds: 220),
  reverseTransitionDuration: const Duration(milliseconds: 180),
  pageBuilder: (context, _, _) => builder(context),
  transitionsBuilder: (context, animation, _, child) {
    if (MediaQuery.disableAnimationsOf(context)) return child;
    final curved = CurvedAnimation(
      parent: animation,
      curve: Curves.easeOutCubic,
      reverseCurve: Curves.easeInCubic,
    );
    return FadeTransition(
      opacity: curved,
      child: ScaleTransition(
        scale: Tween<double>(begin: 0.96, end: 1.0).animate(curved),
        child: child,
      ),
    );
  },
);
