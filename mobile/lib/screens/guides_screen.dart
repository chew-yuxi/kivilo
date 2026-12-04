import 'package:flutter/material.dart';

import '../config.dart';
import '../models/listing.dart';
import '../services/api.dart';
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
    this.demoImageBuilder,
  });

  final Api? api;
  final String source;
  final ImageProvider Function(String url)? demoImageBuilder;

  @override
  State<GuidesScreen> createState() => _GuidesScreenState();
}

class _GuidesScreenState extends State<GuidesScreen> {
  final _search = TextEditingController();
  KiviloGuideCategory _category = KiviloGuideCategory.all;

  @override
  void initState() {
    super.initState();
    ProductEvents.current?.record(ProductScreenName.guides);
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

  List<KiviloGuide> get _filtered {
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
    final visible = _filtered;

    return Scaffold(
      backgroundColor: kivilo.canvas,
      appBar: AppBar(
        title: const Text('Kivilo Guides'),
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
              'Step-by-step help for handovers, staging, tenancies and compliance.',
              style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
            ),
            const SizedBox(height: 14),
            TextField(
              controller: _search,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(
                hintText: 'Search all 10 guides...',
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
            if (visible.isEmpty) ...[
              Card(
                color: kivilo.surface,
                child: Padding(
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    children: [
                      Text(
                        _search.text.trim().isNotEmpty
                            ? 'No guides match "${_search.text.trim()}"'
                            : 'No guides in this category yet',
                        textAlign: TextAlign.center,
                        style: text.titleMedium,
                      ),
                      const SizedBox(height: 6),
                      Text(
                        'Try a broader word or clear your filters to browse all 10 guides.',
                        textAlign: TextAlign.center,
                        style: text.bodySmall?.copyWith(
                          color: kivilo.inkSecondary,
                        ),
                      ),
                      const SizedBox(height: 14),
                      OutlinedButton(
                        onPressed: () => setState(() {
                          _search.clear();
                          _category = KiviloGuideCategory.all;
                        }),
                        child: Text(
                          _search.text.trim().isNotEmpty
                              ? 'Clear search'
                              : 'Show all guides',
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 10),
            ],
            for (final guide in visible) ...[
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
                        Container(
                          width: 40,
                          height: 40,
                          decoration: BoxDecoration(
                            color: kivilo.roseBlush,
                            borderRadius: BorderRadius.circular(11),
                          ),
                          child: Icon(guide.icon, size: 20, color: kivilo.accent),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                guide.title,
                                style: text.titleSmall?.copyWith(
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              const SizedBox(height: 3),
                              Text(
                                guide.summary,
                                style: text.bodySmall?.copyWith(
                                  color: kivilo.inkSecondary,
                                  height: 1.35,
                                ),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                '${guide.readTime} read, ${guide.steps.length} steps',
                                style: TextStyle(
                                  color: kivilo.inkSubtle,
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ],
                          ),
                        ),
                        Icon(Icons.chevron_right, color: kivilo.inkSubtle),
                      ],
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 10),
            ],
            const SizedBox(height: 14),
            Card(
              color: kivilo.surface,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'Still need help?',
                      style: text.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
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
            Text(
              guide.summary,
              style: text.bodyLarge?.copyWith(color: kivilo.inkSecondary),
            ),
            const SizedBox(height: 18),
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
                        style: TextStyle(
                          color: kivilo.accent,
                          fontSize: 12,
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
                    Text(
                      'Tips',
                      style: text.labelLarge?.copyWith(fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 6),
                    for (final tip in guide.tips) ...[
                      Text(
                        '• $tip',
                        style: text.bodySmall?.copyWith(
                          color: kivilo.inkSecondary,
                          height: 1.4,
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
