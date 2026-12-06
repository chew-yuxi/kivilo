import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../screens/marketing_photos_screen.dart';
import '../services/photo_cache.dart';
import '../services/product_events.dart';
import 'kivilo_components.dart';
import 'kivilo_icons.dart';
import 'kivilo_theme.dart';

List<String> appWelcomeImageUrls(String origin) {
  final base = origin.endsWith('/')
      ? origin.substring(0, origin.length - 1)
      : origin;
  return [
    '$base/onboarding/welcome-handover.jpg',
    '$base/marketing-demo/bedroom-before.jpg',
    '$base/marketing-demo/bedroom-after.jpg',
    '$base/onboarding/welcome-tenancy.jpg',
  ];
}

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
  bool _prefetched = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_prefetched) return;
    _prefetched = true;
    final width = _heroCacheWidth(context);
    for (final url in appWelcomeImageUrls(widget.origin)) {
      unawaited(
        precacheImage(
          _imageFor(url, cacheWidth: width),
          context,
        ).catchError((_) {}),
      );
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  int _heroCacheWidth(BuildContext context) =>
      (MediaQuery.sizeOf(context).width * MediaQuery.devicePixelRatioOf(context))
          .round()
          .clamp(320, 1200);

  ImageProvider _imageFor(String url, {int? cacheWidth}) =>
      widget.imageBuilder?.call(url) ??
      ResizeImage.resizeIfNeeded(cacheWidth, null, StoredNetworkImage(url));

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
    final heroCacheWidth = _heroCacheWidth(context);
    final urls = appWelcomeImageUrls(widget.origin);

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
                height: 332,
                child: PageView(
                  controller: _controller,
                  onPageChanged: (idx) {
                    HapticFeedback.selectionClick();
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
                    _WelcomeHeroSlide(
                      eyebrow: '01  HANDOVERS',
                      title: 'Handovers that hold up',
                      subtitle:
                          'Snap offline room photos, lock inventories on send, and compare check-outs fairly.',
                      hero: _IllustratedHeroFrame(
                        image: _imageFor(urls[0], cacheWidth: heroCacheWidth),
                        fallbackKind: _HeroFallbackKind.handover,
                      ),
                    ),
                    _WelcomeHeroSlide(
                      eyebrow: '02  MARKETING',
                      title: 'Stage messy rooms fast',
                      subtitle:
                          'Brighten and stage messy rooms to true scale, then share tracked listing links.',
                      hero: BeforeAfterComparisonViewer(
                        beforeImage: _imageFor(
                          urls[1],
                          cacheWidth: heroCacheWidth,
                        ),
                        afterImage: _imageFor(
                          urls[2],
                          cacheWidth: heroCacheWidth,
                        ),
                        beforeLabel: 'Messy room',
                        afterLabel: 'Japandi staged',
                        split: _split,
                        onSplitChanged: (v) => setState(() => _split = v),
                      ),
                    ),
                    _WelcomeHeroSlide(
                      eyebrow: '03  REPAIRS & HELP',
                      title: 'Repairs and 24/7 help',
                      subtitle:
                          'Log repairs, track renewals, and chat with Kivilo AI or our Singapore team.',
                      hero: _IllustratedHeroFrame(
                        image: _imageFor(urls[3], cacheWidth: heroCacheWidth),
                        fallbackKind: _HeroFallbackKind.tenancy,
                      ),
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
                      duration: MediaQuery.disableAnimationsOf(context)
                          ? Duration.zero
                          : const Duration(milliseconds: 180),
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
                  HapticFeedback.selectionClick();
                  if (_page < 2) {
                    if (MediaQuery.disableAnimationsOf(context)) {
                      _controller.jumpToPage(_page + 1);
                    } else {
                      _controller.nextPage(
                        duration: const Duration(milliseconds: 240),
                        curve: Curves.easeOutCubic,
                      );
                    }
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

class _WelcomeHeroSlide extends StatelessWidget {
  const _WelcomeHeroSlide({
    required this.eyebrow,
    required this.title,
    required this.subtitle,
    required this.hero,
  });

  final String eyebrow;
  final String title;
  final String subtitle;
  final Widget hero;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          eyebrow,
          style: text.labelSmall?.copyWith(
            color: kivilo.accent,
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
        const SizedBox(height: 10),
        Expanded(child: hero),
        const SizedBox(height: 10),
        Text(
          subtitle,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: text.bodyMedium?.copyWith(
            color: kivilo.inkSecondary,
            height: 1.35,
          ),
        ),
      ],
    );
  }
}

enum _HeroFallbackKind { handover, tenancy }

class _IllustratedHeroFrame extends StatelessWidget {
  const _IllustratedHeroFrame({
    required this.image,
    required this.fallbackKind,
  });

  final ImageProvider image;
  final _HeroFallbackKind fallbackKind;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final fallback = DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            kivilo.surfaceRaised,
            Color.alphaBlend(
              kivilo.accent.withValues(alpha: 0.14),
              kivilo.surface,
            ),
          ],
        ),
      ),
      child: Center(
        child: Container(
          width: 72,
          height: 72,
          decoration: BoxDecoration(
            color: kivilo.roseBlush,
            borderRadius: BorderRadius.circular(22),
            border: Border.all(
              color: kivilo.accent.withValues(alpha: 0.35),
            ),
          ),
          child: Icon(
            fallbackKind == _HeroFallbackKind.handover
                ? Icons.key_outlined
                : Icons.chat_bubble_outline,
            size: 34,
            color: kivilo.accent,
          ),
        ),
      ),
    );
    return Container(
      decoration: BoxDecoration(
        color: kivilo.surfaceRaised,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: kivilo.hairline),
      ),
      clipBehavior: Clip.antiAlias,
      child: Image(
        image: image,
        fit: BoxFit.cover,
        gaplessPlayback: true,
        width: double.infinity,
        height: double.infinity,
        frameBuilder: (context, child, frame, wasSync) {
          if (wasSync) return child;
          final reduceMotion = MediaQuery.disableAnimationsOf(context);
          if (reduceMotion) return frame == null ? fallback : child;
          return Stack(
            fit: StackFit.expand,
            children: [
              fallback,
              AnimatedOpacity(
                opacity: frame == null ? 0 : 1,
                duration: const Duration(milliseconds: 180),
                curve: Curves.easeOut,
                child: child,
              ),
            ],
          );
        },
        errorBuilder: (_, _, _) => fallback,
      ),
    );
  }
}
