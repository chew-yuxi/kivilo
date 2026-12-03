import 'package:flutter/material.dart';

import 'kivilo_theme.dart';

/// Keeps the current place and its parent visible after the page heading scrolls away.
class PageContextTitle extends StatelessWidget {
  const PageContextTitle({
    super.key,
    required this.title,
    required this.contextLabel,
  });

  final String title;
  final String contextLabel;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            color: kivilo.ink,
            fontSize: 17,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          contextLabel,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(color: kivilo.inkSecondary, fontSize: 12),
        ),
      ],
    );
  }
}
