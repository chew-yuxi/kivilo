import 'dart:async';

import 'package:flutter/material.dart';

import '../config.dart';
import '../models/listing.dart';
import '../services/api.dart';
import '../services/photo_cache.dart';
import '../services/product_events.dart';
import '../ui/app_welcome_drawer.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_guides.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';
import '../ui/marketing_walkthrough_drawer.dart';
import '../ui/search_icon.dart';
import 'support_chat_screen.dart';

class GuidesScreen extends StatefulWidget {
  const GuidesScreen({
    super.key,
    this.api,
    this.source = 'home',
    this.initialSection = 0,
    this.demoImageBuilder,
  });

  final Api? api;
  final String source;
  final int initialSection;
  final ImageProvider Function(String url)? demoImageBuilder;

  @override
  State<GuidesScreen> createState() => _GuidesScreenState();
}

class _GuidesScreenState extends State<GuidesScreen> {
  final _search = TextEditingController();
  late int _section = widget.initialSection.clamp(0, 1);
  KiviloGuideCategory _category = KiviloGuideCategory.all;
  String? _expandedFaqSlug;
  bool _prefetchedGuides = false;
  bool _prefetchedFaqs = false;

  String _urlFor(String imagePath) {
    final base = Config.apiBase.trim().isEmpty
        ? 'https://my.kivilo.app'
        : Config.apiBase.trim();
    final origin = base.endsWith('/')
        ? base.substring(0, base.length - 1)
        : base;
    return '$origin$imagePath';
  }

  ImageProvider _providerFor(String url, {int? cacheWidth}) =>
      widget.demoImageBuilder?.call(url) ??
      ResizeImage.resizeIfNeeded(cacheWidth, null, StoredNetworkImage(url));

  void _prefetchVisibleAssets() {
    final dpr = MediaQuery.devicePixelRatioOf(context);
    if (_section == 0 && !_prefetchedGuides) {
      _prefetchedGuides = true;
      final thumbWidth = (66 * dpr).round().clamp(132, 320);
      for (final guide in kiviloGuidesCatalog) {
        unawaited(
          precacheImage(
            _providerFor(_urlFor(guide.thumbPath), cacheWidth: thumbWidth),
            context,
          ).catchError((_) {}),
        );
      }
      if (widget.demoImageBuilder == null) {
        unawaited(
          PhotoCache.prefetch({
            for (final g in kiviloGuidesCatalog) _urlFor(g.imagePath),
            for (final f in kiviloFaqsCatalog) _urlFor(f.imagePath),
          }),
        );
      }
    } else if (_section == 1 && !_prefetchedFaqs) {
      _prefetchedFaqs = true;
      final previewWidth =
          (MediaQuery.sizeOf(context).width * dpr).round().clamp(400, 1200);
      final seen = <String>{};
      for (final faq in kiviloFaqsCatalog) {
        if (!seen.add(faq.imagePath)) continue;
        unawaited(
          precacheImage(
            _providerFor(_urlFor(faq.imagePath), cacheWidth: previewWidth),
            context,
          ).catchError((_) {}),
        );
      }
    }
  }

  @override
  void initState() {
    super.initState();
    ProductEvents.current?.record(ProductScreenName.guides);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _prefetchVisibleAssets();
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  String _categoryLabel(KiviloGuideCategory c) => switch (c) {
    KiviloGuideCategory.all => 'All',
    KiviloGuideCategory.handovers => 'Handovers',
    KiviloGuideCategory.marketing => 'Marketing',
    KiviloGuideCategory.tenancy => 'Tenancy',
    KiviloGuideCategory.teamsBilling => 'Teams & Billing',
  };

  List<KiviloGuide> get _filteredGuides {
    final q = _search.text.trim().toLowerCase();
    return kiviloGuidesCatalog.where((g) {
      if (_category != KiviloGuideCategory.all && g.category != _category) {
        return false;
      }
      if (q.isEmpty) return true;
      final hay = [
        g.title,
        g.summary,
        ...g.steps,
        ...g.tips,
      ].join(' ').toLowerCase();
      return hay.contains(q);
    }).toList();
  }

  List<KiviloFaq> get _filteredFaqs {
    final q = _search.text.trim().toLowerCase();
    if (q.isEmpty) return kiviloFaqsCatalog;
    return kiviloFaqsCatalog.where((faq) {
      final hay = [faq.question, faq.answer, faq.imageCaption]
          .join(' ')
          .toLowerCase();
      return hay.contains(q);
    }).toList();
  }

  void _openGuide(KiviloGuide guide) {
    ProductEvents.current?.recordAction('guide_viewed', {
      'slug': guide.slug,
      'source': widget.source,
    });
    Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => _GuideDetailScreen(
          guide: guide,
          api: widget.api,
          demoImageBuilder: widget.demoImageBuilder,
        ),
      ),
    );
  }

  void _openSupport() {
    Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => SupportChatScreen(api: widget.api, source: 'guides'),
      ),
    );
  }

  Future<void> _replayWelcome() async {
    final origin = Config.apiBase.trim().isEmpty
        ? 'https://my.kivilo.app'
        : Config.apiBase;
    await showAppWelcomeDrawer(
      context: context,
      origin: origin,
      imageBuilder: widget.demoImageBuilder,
    );
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final visibleGuides = _filteredGuides;
    final visibleFaqs = _filteredFaqs;

    return Scaffold(
      backgroundColor: kivilo.canvas,
      appBar: AppBar(
        title: const Text('Guides & FAQs'),
        actions: [
          TextButton(
            style: kiviloTertiaryStyle(context).copyWith(
              minimumSize: const WidgetStatePropertyAll(Size(0, 44)),
              padding: const WidgetStatePropertyAll(
                EdgeInsets.symmetric(horizontal: 12),
              ),
            ),
            onPressed: _replayWelcome,
            child: const Text('Welcome tour'),
          ),
        ],
      ),
      body: KiviloContent(
        maxWidth: 840,
        child: ListView(
          padding: kiviloScreenPadding,
          children: [
            Text(
              'Step-by-step screens and answers for handovers, staging, tenancies and teams.',
              style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
            ),
            const SizedBox(height: 14),
            KiviloSegmentedControl<int>(
              value: _section,
              options: const [
                KiviloSegmentOption(value: 0, label: 'Guides'),
                KiviloSegmentOption(value: 1, label: 'FAQs'),
              ],
              onChanged: (next) {
                if (next != null && next != _section) {
                  setState(() => _section = next);
                  _prefetchVisibleAssets();
                }
              },
            ),
            const SizedBox(height: 14),
            TextField(
              controller: _search,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(
                hintText: _section == 0
                    ? 'Search all 10 guides...'
                    : 'Search FAQs...',
                prefixIcon: Padding(
                  padding: const EdgeInsets.all(12),
                  child: SearchIcon(size: 18, color: kivilo.inkSecondary),
                ),
                suffixIcon: _search.text.isEmpty
                    ? null
                    : IconButton(
                        tooltip: 'Clear search',
                        onPressed: () => setState(_search.clear),
                        icon: const Icon(Icons.close),
                      ),
                filled: true,
                fillColor: kivilo.surface,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(14),
                  borderSide: BorderSide.none,
                ),
              ),
            ),
            if (_section == 0) ...[
              const SizedBox(height: 12),
              KiviloFilterPills(
                labels: [
                  for (final c in KiviloGuideCategory.values) _categoryLabel(c),
                ],
                selected: KiviloGuideCategory.values.indexOf(_category),
                onChanged: (idx) => setState(
                  () => _category = KiviloGuideCategory.values[idx],
                ),
              ),
              const SizedBox(height: 16),
              if (visibleGuides.isEmpty) ...[
                _EmptyHelpCard(
                  title: _search.text.trim().isNotEmpty
                      ? 'No guides match "${_search.text.trim()}"'
                      : 'No guides in this category yet',
                  subtitle:
                      'Try a broader word or clear your filters to browse all 10 guides.',
                  actionLabel: _search.text.trim().isNotEmpty
                      ? 'Clear search'
                      : 'Show all guides',
                  onPressed: () => setState(() {
                    _search.clear();
                    _category = KiviloGuideCategory.all;
                  }),
                ),
                const SizedBox(height: 10),
              ],
              for (final guide in visibleGuides) ...[
                Card(
                  color: kivilo.surface,
                  clipBehavior: Clip.antiAlias,
                  child: InkWell(
                    onTap: () => _openGuide(guide),
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          _GuideScreenPreview(
                            imagePath: guide.thumbPath,
                            caption: guide.imageCaption,
                            fallbackIcon: guide.icon,
                            demoImageBuilder: widget.demoImageBuilder,
                            compact: true,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(guide.title, style: text.titleMedium),
                                const SizedBox(height: 4),
                                Text(
                                  guide.summary,
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: text.bodySmall?.copyWith(
                                    color: kivilo.inkSecondary,
                                    height: 1.4,
                                  ),
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  '${guide.readTime} read, ${guide.steps.length} steps',
                                  style: text.labelMedium?.copyWith(
                                    color: kivilo.inkSubtle,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          Padding(
                            padding: const EdgeInsets.only(top: 2),
                            child: Icon(
                              Icons.chevron_right,
                              color: kivilo.inkSubtle,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 10),
              ],
            ] else ...[
              const SizedBox(height: 16),
              if (visibleFaqs.isEmpty) ...[
                _EmptyHelpCard(
                  title: 'No FAQs match "${_search.text.trim()}"',
                  subtitle:
                      'Try a broader word or clear your search to view all FAQs.',
                  actionLabel: 'Clear search',
                  onPressed: () => setState(_search.clear),
                ),
                const SizedBox(height: 10),
              ],
              for (final faq in visibleFaqs) ...[
                _FaqCard(
                  faq: faq,
                  expanded: _expandedFaqSlug == faq.slug,
                  demoImageBuilder: widget.demoImageBuilder,
                  onToggle: () => setState(() {
                    _expandedFaqSlug = _expandedFaqSlug == faq.slug
                        ? null
                        : faq.slug;
                  }),
                  onOpenGuide: () {
                    final target = kiviloGuidesCatalog.firstWhere(
                      (g) => g.slug == faq.guideSlug,
                      orElse: () => kiviloGuidesCatalog.first,
                    );
                    _openGuide(target);
                  },
                ),
                const SizedBox(height: 10),
              ],
            ],
            const SizedBox(height: 14),
            Card(
              color: kivilo.surface,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text('Still need help?', style: text.titleMedium),
                    const SizedBox(height: 4),
                    Text(
                      'Chat directly with Kivilo AI and our Singapore support team.',
                      style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
                    ),
                    const SizedBox(height: 12),
                    FilledButton.icon(
                      onPressed: _openSupport,
                      icon: const Icon(Icons.chat_bubble_outline, size: 18),
                      label: const Text('Chat with Kivilo Support'),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _EmptyHelpCard extends StatelessWidget {
  const _EmptyHelpCard({
    required this.title,
    required this.subtitle,
    required this.actionLabel,
    required this.onPressed,
  });

  final String title;
  final String subtitle;
  final String actionLabel;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Card(
      color: kivilo.surface,
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          children: [
            Text(title, textAlign: TextAlign.center, style: text.titleMedium),
            const SizedBox(height: 6),
            Text(
              subtitle,
              textAlign: TextAlign.center,
              style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
            ),
            const SizedBox(height: 14),
            OutlinedButton(onPressed: onPressed, child: Text(actionLabel)),
          ],
        ),
      ),
    );
  }
}

class _FaqCard extends StatelessWidget {
  const _FaqCard({
    required this.faq,
    required this.expanded,
    required this.onToggle,
    required this.onOpenGuide,
    this.demoImageBuilder,
  });

  final KiviloFaq faq;
  final bool expanded;
  final VoidCallback onToggle;
  final VoidCallback onOpenGuide;
  final ImageProvider Function(String url)? demoImageBuilder;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Card(
      color: kivilo.surface,
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          InkWell(
            onTap: onToggle,
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(child: Text(faq.question, style: text.titleMedium)),
                  const SizedBox(width: 10),
                  AnimatedRotation(
                    turns: expanded ? 0.5 : 0,
                    duration: const Duration(milliseconds: 200),
                    child: Icon(
                      Icons.keyboard_arrow_down_rounded,
                      color: kivilo.inkSubtle,
                    ),
                  ),
                ],
              ),
            ),
          ),
          AnimatedSize(
            duration: const Duration(milliseconds: 200),
            curve: Curves.easeOutCubic,
            alignment: Alignment.topCenter,
            child: expanded
                ? Padding(
                    padding: const EdgeInsets.fromLTRB(14, 0, 14, 14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Divider(height: 1, color: kivilo.hairline),
                        const SizedBox(height: 12),
                        Text(
                          faq.answer,
                          style: text.bodyMedium?.copyWith(
                            color: kivilo.inkSecondary,
                            height: 1.5,
                          ),
                        ),
                        const SizedBox(height: 14),
                        _GuideScreenPreview(
                          imagePath: faq.imagePath,
                          caption: faq.imageCaption,
                          fallbackIcon: faq.icon,
                          demoImageBuilder: demoImageBuilder,
                        ),
                        const SizedBox(height: 10),
                        Align(
                          alignment: Alignment.centerLeft,
                          child: TextButton(
                            style: kiviloTertiaryStyle(context),
                            onPressed: onOpenGuide,
                            child: const Text('Read full guide'),
                          ),
                        ),
                      ],
                    ),
                  )
                : const SizedBox.shrink(),
          ),
        ],
      ),
    );
  }
}

class _GuideScreenPreview extends StatelessWidget {
  const _GuideScreenPreview({
    required this.imagePath,
    required this.caption,
    required this.fallbackIcon,
    this.demoImageBuilder,
    this.compact = false,
    this.placeholderPath,
  });

  final String imagePath;
  final String caption;
  final IconData fallbackIcon;
  final ImageProvider Function(String url)? demoImageBuilder;
  final bool compact;
  final String? placeholderPath;

  String _urlFor(String path) {
    final base = Config.apiBase.trim().isEmpty
        ? 'https://my.kivilo.app'
        : Config.apiBase.trim();
    final origin = base.endsWith('/') ? base.substring(0, base.length - 1) : base;
    return '$origin$path';
  }

  ImageProvider _provider({int? cacheWidth}) => _providerForPath(
    imagePath,
    cacheWidth: cacheWidth,
  );

  ImageProvider _providerForPath(String path, {int? cacheWidth}) {
    final url = _urlFor(path);
    return demoImageBuilder?.call(url) ??
        ResizeImage.resizeIfNeeded(cacheWidth, null, StoredNetworkImage(url));
  }

  Widget _fadeFrame(
    BuildContext context,
    Widget child,
    int? frame,
    bool wasSync,
    Widget placeholder,
  ) {
    if (wasSync) return child;
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    if (reduceMotion) return frame == null ? placeholder : child;
    return Stack(
      fit: StackFit.expand,
      children: [
        placeholder,
        AnimatedOpacity(
          opacity: frame == null ? 0 : 1,
          duration: const Duration(milliseconds: 150),
          curve: Curves.easeOut,
          child: child,
        ),
      ],
    );
  }

  void _openZoom(BuildContext context, ImageProvider provider) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    showDialog<void>(
      context: context,
      builder: (ctx) => Dialog.fullscreen(
        backgroundColor: Colors.black.withValues(alpha: 0.92),
        child: SafeArea(
          child: Column(
            children: [
              Align(
                alignment: Alignment.topRight,
                child: Padding(
                  padding: const EdgeInsets.all(8),
                  child: IconButton(
                    tooltip: 'Close preview',
                    onPressed: () => Navigator.of(ctx).pop(),
                    icon: const Icon(Icons.close, color: Colors.white),
                  ),
                ),
              ),
              Expanded(
                child: InteractiveViewer(
                  minScale: 1,
                  maxScale: 3.5,
                  child: Center(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(14),
                        child: Image(
                          image: provider,
                          fit: BoxFit.contain,
                          errorBuilder: (_, _, _) => Container(
                            padding: const EdgeInsets.all(24),
                            decoration: BoxDecoration(
                              color: kivilo.surfaceRaised,
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: Icon(
                              fallbackIcon,
                              size: 40,
                              color: kivilo.accent,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
                child: Text(
                  caption,
                  textAlign: TextAlign.center,
                  style: text.bodySmall?.copyWith(color: Colors.white70),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final dpr = MediaQuery.devicePixelRatioOf(context);

    if (compact) {
      final thumbWidth = (66 * dpr).round().clamp(132, 320);
      final compactPlaceholder = DecoratedBox(
        decoration: BoxDecoration(color: kivilo.roseBlush),
      );
      return Container(
        width: 66,
        height: 88,
        decoration: BoxDecoration(
          color: kivilo.roseBlush,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: kivilo.hairline),
        ),
        clipBehavior: Clip.antiAlias,
        child: Image(
          image: _provider(cacheWidth: thumbWidth),
          fit: BoxFit.cover,
          gaplessPlayback: true,
          frameBuilder: (ctx, child, frame, wasSync) =>
              _fadeFrame(ctx, child, frame, wasSync, compactPlaceholder),
          errorBuilder: (_, _, _) => Center(
            child: Icon(fallbackIcon, size: 22, color: kivilo.accent),
          ),
        ),
      );
    }

    final previewWidth =
        (MediaQuery.sizeOf(context).width * dpr).round().clamp(400, 1200);
    final basePlaceholder = DecoratedBox(
      decoration: BoxDecoration(color: kivilo.surfaceRaised),
    );
    final previewPlaceholder = placeholderPath == null
        ? basePlaceholder
        : Image(
            image: _providerForPath(
              placeholderPath!,
              cacheWidth: (66 * dpr).round().clamp(132, 320),
            ),
            fit: BoxFit.cover,
            gaplessPlayback: true,
            errorBuilder: (_, _, _) => basePlaceholder,
          );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          decoration: BoxDecoration(
            color: kivilo.surfaceRaised,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: kivilo.hairline),
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: () => _openZoom(context, _provider()),
            child: AspectRatio(
              aspectRatio: 16 / 10,
              child: Image(
                image: _provider(cacheWidth: previewWidth),
                fit: BoxFit.cover,
                gaplessPlayback: true,
                frameBuilder: (ctx, child, frame, wasSync) =>
                    _fadeFrame(ctx, child, frame, wasSync, previewPlaceholder),
                errorBuilder: (_, _, _) => Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(fallbackIcon, size: 32, color: kivilo.accent),
                      const SizedBox(height: 6),
                      Text(
                        'Screen preview available online',
                        style: text.bodySmall?.copyWith(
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
        const SizedBox(height: 8),
        Text(
          caption,
          style: text.bodySmall?.copyWith(
            color: kivilo.inkSecondary,
            height: 1.4,
          ),
        ),
      ],
    );
  }
}

class _GuideDetailScreen extends StatelessWidget {
  const _GuideDetailScreen({
    required this.guide,
    this.api,
    this.demoImageBuilder,
  });

  final KiviloGuide guide;
  final Api? api;
  final ImageProvider Function(String url)? demoImageBuilder;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Scaffold(
      backgroundColor: kivilo.canvas,
      appBar: AppBar(title: Text(guide.title)),
      body: KiviloContent(
        maxWidth: 800,
        child: ListView(
          padding: kiviloScreenPadding,
          children: [
            _GuideScreenPreview(
              imagePath: guide.imagePath,
              caption: guide.imageCaption,
              fallbackIcon: guide.icon,
              demoImageBuilder: demoImageBuilder,
              placeholderPath: guide.thumbPath,
            ),
            const SizedBox(height: 16),
            Text(
              guide.summary,
              style: text.bodyMedium?.copyWith(
                color: kivilo.inkSecondary,
                height: 1.5,
              ),
            ),
            const SizedBox(height: 18),
            Text('Step by step', style: text.titleMedium),
            const SizedBox(height: 12),
            for (var i = 0; i < guide.steps.length; i++) ...[
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      width: 24,
                      height: 24,
                      decoration: BoxDecoration(
                        color: kivilo.roseBlush,
                        shape: BoxShape.circle,
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        '${i + 1}',
                        style: text.labelMedium?.copyWith(
                          color: kivilo.accent,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        guide.steps[i],
                        style: text.bodyMedium?.copyWith(height: 1.45),
                      ),
                    ),
                  ],
                ),
              ),
            ],
            if (guide.tips.isNotEmpty) ...[
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: kivilo.surface,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Tips', style: text.titleSmall),
                    const SizedBox(height: 6),
                    for (final tip in guide.tips) ...[
                      Text(
                        'Tip: $tip',
                        style: text.bodyMedium?.copyWith(
                          color: kivilo.inkSecondary,
                          height: 1.45,
                        ),
                      ),
                      const SizedBox(height: 4),
                    ],
                  ],
                ),
              ),
            ],
            if (guide.slug == 'marketing-virtual-staging') ...[
              const SizedBox(height: 16),
              OutlinedButton(
                onPressed: () {
                  showMarketingWalkthroughDrawer(
                    context: context,
                    origin: Config.apiBase.trim().isEmpty
                        ? 'https://my.kivilo.app'
                        : Config.apiBase,
                    usage: const StagingUsage(
                      used: 0,
                      limit: 1,
                      remaining: 1,
                      plan: 'FREE',
                      isTrial: true,
                    ),
                    imageBuilder: demoImageBuilder,
                    trigger: 'guide',
                  );
                },
                child: const Text('Open interactive staging walkthrough'),
              ),
            ],
            const SizedBox(height: 14),
            FilledButton.icon(
              onPressed: () => Navigator.of(context).push<void>(
                MaterialPageRoute(
                  builder: (_) =>
                      SupportChatScreen(api: api, source: 'guides'),
                ),
              ),
              icon: const Icon(Icons.chat_bubble_outline, size: 18),
              label: const Text('Ask Kivilo Support about this'),
            ),
          ],
        ),
      ),
    );
  }
}
