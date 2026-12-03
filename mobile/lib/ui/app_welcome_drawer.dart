import 'package:flutter/material.dart';

import '../screens/marketing_photos_screen.dart';
import '../services/photo_cache.dart';
import '../services/product_events.dart';
import 'kivilo_components.dart';
import 'kivilo_icons.dart';
import 'kivilo_theme.dart';

Future<void> showAppWelcomeDrawer({
  required BuildContext context,
  required String origin,
  ImageProvider Function(String url)? imageBuilder,
}) {
  ProductEvents.current?.recordAction('marketing_walkthrough_viewed', {
    'trigger': 'first_visit',
    'slide': 0,
  });
  return showKiviloDrawer<void>(
    context: context,
    builder: (_) => _AppWelcomeSheet(
      origin: origin,
      imageBuilder: imageBuilder,
    ),
  );
}

class _AppWelcomeSheet extends StatefulWidget {
  const _AppWelcomeSheet({required this.origin, this.imageBuilder});

  final String origin;
  final ImageProvider Function(String url)? imageBuilder;

  @override
  State<_AppWelcomeSheet> createState() => _AppWelcomeSheetState();
}

class _AppWelcomeSheetState extends State<_AppWelcomeSheet> {
  final _controller = PageController();
  int _page = 0;
  double _split = 0.5;
  final Set<int> _seen = {0};

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  ImageProvider _imageFor(String url) =>
      widget.imageBuilder?.call(url) ?? StoredNetworkImage(url);

  void _done(String action) {
    ProductEvents.current?.recordAction('marketing_walkthrough_completed', {
      'slidesViewed': _seen.length,
      'action': action,
    });
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final base = widget.origin.endsWith('/')
        ? widget.origin.substring(0, widget.origin.length - 1)
        : widget.origin;

    return SafeArea(
      top: false,
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.sizeOf(context).height * 0.85,
        ),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    children: [
                      const KiviloOpenDoorMark(size: 26),
                      const SizedBox(width: 8),
                      Text(
                        'Welcome to Kivilo',
                        style: text.titleMedium?.copyWith(
                          color: kivilo.ink,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ],
                  ),
                  TextButton(
                    onPressed: () => _done('dismiss'),
                    child: Text(
                      'Skip',
                      style: TextStyle(color: kivilo.inkSecondary),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              SizedBox(
                height: 356,
                child: PageView(
                  controller: _controller,
                  onPageChanged: (idx) {
                    setState(() {
                      _page = idx;
                      _seen.add(idx);
                    });
                    ProductEvents.current?.recordAction(
                      'marketing_walkthrough_viewed',
                      {'trigger': 'first_visit', 'slide': idx},
                    );
                  },
                  children: [
                    _WelcomeSlideCard(
                      icon: Icons.key_outlined,
                      eyebrow: '1 · CHECK-IN & CHECK-OUT',
                      title: 'Fast handovers that hold up later',
                      body:
                          'Snap item-linked photos and walkthrough videos even without signal in basements. Freeze inventories on Send, collect both signatures, and compare against the exact check-in baseline at check-out.',
                      highlightTitle: 'Every capture stays on device first',
                      highlightBody:
                          'Uploads resume cleanly in the background whenever reception returns.',
                    ),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          '2 · VIRTUAL STAGING & MARKETING',
                          style: TextStyle(
                            color: kivilo.accent,
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 0.7,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Clear messy rooms in seconds',
                          style: text.titleLarge?.copyWith(
                            color: kivilo.ink,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 10),
                        Expanded(
                          child: BeforeAfterComparisonViewer(
                            beforeImage: _imageFor(
                              '$base/marketing-demo/bedroom-before.jpg',
                            ),
                            afterImage: _imageFor(
                              '$base/marketing-demo/bedroom-after.jpg',
                            ),
                            beforeLabel: 'Messy room',
                            afterLabel: 'Japandi staged',
                            split: _split,
                            onSplitChanged: (v) => setState(() => _split = v),
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'Free HDR brightening plus 4 SG staging styles, MRT & 1 km school copy, and tracked enquiry links.',
                          style: TextStyle(
                            color: kivilo.inkSecondary,
                            fontSize: 12.5,
                            height: 1.35,
                          ),
                        ),
                      ],
                    ),
                    _WelcomeSlideCard(
                      icon: Icons.chat_bubble_outline,
                      eyebrow: '3 · TENANCY CONTROL & SUPPORT',
                      title: 'Repairs, renewals and 24/7 help',
                      body:
                          'Track mid-tenancy repairs, renewals, CDD client checks, and team permissions cleanly in one workspace. Tap View guides or Chat with us anytime for instant answers or direct human help.',
                      highlightTitle: 'Always human-backed',
                      highlightBody:
                          'Kivilo AI answers guide questions fast and loops in our Singapore team right inside the chat.',
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  for (var i = 0; i < 3; i++) ...[
                    if (i > 0) const SizedBox(width: 6),
                    AnimatedContainer(
                      duration: const Duration(milliseconds: 180),
                      width: i == _page ? 20 : 7,
                      height: 7,
                      decoration: BoxDecoration(
                        color: i == _page ? kivilo.accent : kivilo.hairline,
                        borderRadius: BorderRadius.circular(99),
                      ),
                    ),
                  ],
                ],
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: () {
                  if (_page < 2) {
                    _controller.nextPage(
                      duration: const Duration(milliseconds: 240),
                      curve: Curves.easeOutCubic,
                    );
                  } else {
                    _done('start_campaign');
                  }
                },
                child: Text(_page < 2 ? 'Next' : 'Get started'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _WelcomeSlideCard extends StatelessWidget {
  const _WelcomeSlideCard({
    required this.icon,
    required this.eyebrow,
    required this.title,
    required this.body,
    required this.highlightTitle,
    required this.highlightBody,
  });

  final IconData icon;
  final String eyebrow;
  final String title;
  final String body;
  final String highlightTitle;
  final String highlightBody;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          eyebrow,
          style: TextStyle(
            color: kivilo.accent,
            fontSize: 11,
            fontWeight: FontWeight.w800,
            letterSpacing: 0.7,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          title,
          style: text.titleLarge?.copyWith(
            color: kivilo.ink,
            fontWeight: FontWeight.w800,
          ),
        ),
        const SizedBox(height: 14),
        Container(
          width: 52,
          height: 52,
          alignment: Alignment.centerLeft,
          child: Container(
            width: 48,
            height: 48,
            decoration: BoxDecoration(
              color: kivilo.roseBlush,
              borderRadius: BorderRadius.circular(14),
            ),
            child: Icon(icon, size: 24, color: kivilo.accent),
          ),
        ),
        const SizedBox(height: 12),
        Text(
          body,
          style: TextStyle(
            color: kivilo.inkSecondary,
            fontSize: 14,
            height: 1.45,
          ),
        ),
        const Spacer(),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: kivilo.surfaceRaised,
            borderRadius: BorderRadius.circular(14),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                highlightTitle,
                style: TextStyle(
                  color: kivilo.ink,
                  fontSize: 13.5,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 3),
              Text(
                highlightBody,
                style: TextStyle(
                  color: kivilo.inkSecondary,
                  fontSize: 12.5,
                  height: 1.35,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
