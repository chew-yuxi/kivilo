import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../l10n/l10n.dart';
import '../models/listing.dart';
import '../screens/marketing_photos_screen.dart';
import '../services/photo_cache.dart';
import '../services/product_events.dart';
import 'kivilo_components.dart';
import 'kivilo_theme.dart';

class MarketingDemoRoomSpec {
  const MarketingDemoRoomSpec({
    required this.slug,
    required this.label,
    required this.propertyType,
    required this.beforeLabel,
    required this.afterLabel,
    required this.caption,
  });

  final String slug;
  final String label;
  final String propertyType;
  final String beforeLabel;
  final String afterLabel;
  final String caption;
}

const List<MarketingDemoRoomSpec> kMarketingDemoRooms = [
  MarketingDemoRoomSpec(
    slug: 'bedroom',
    label: 'Master bedroom',
    propertyType: 'HDB 4-room, Japandi',
    beforeLabel: 'Messy room',
    afterLabel: 'Japandi staged',
    caption:
        'Walls, aircon, window view and beige tiles stay locked while clutter becomes a calm oak suite.',
  ),
  MarketingDemoRoomSpec(
    slug: 'living',
    label: 'Living room',
    propertyType: 'Condo, Modern Condo',
    beforeLabel: 'Messy room',
    afterLabel: 'Modern staged',
    caption:
        'Balcony glass and skyline stay untouched as boxes and racks clear into a bright lounge.',
  ),
  MarketingDemoRoomSpec(
    slug: 'kitchen',
    label: 'Kitchen',
    propertyType: 'HDB / Condo, Minimalist',
    beforeLabel: 'Cluttered',
    afterLabel: 'Decluttered',
    caption:
        'Cabinets, quartz counters and cooker hood stay exact while dishes and cords disappear.',
  ),
  MarketingDemoRoomSpec(
    slug: 'yard',
    label: 'Service yard',
    propertyType: 'Condo / Landed, Declutter',
    beforeLabel: 'Cluttered',
    afterLabel: 'Clean & bright',
    caption:
        'Grilles, piping and washer alcove stay intact while pails clear into an airy utility nook.',
  ),
];

/// Presents the unified-theme interactive 4-room Marketing walkthrough in a modal drawer.
/// Returns `true` if the agent chose to start a campaign, `false` if dismissed.
Future<bool> showMarketingWalkthroughDrawer({
  required BuildContext context,
  required String origin,
  required StagingUsage usage,
  ImageProvider Function(String url)? imageBuilder,
  String trigger = 'manual',
}) async {
  ProductEvents.current?.recordAction('marketing_walkthrough_viewed', {
    'trigger': trigger,
    'slide': 0,
  });
  final result = await showKiviloDrawer<bool>(
    context: context,
    builder: (_) => MarketingWalkthroughSheet(
      origin: origin,
      usage: usage,
      imageBuilder: imageBuilder,
      trigger: trigger,
    ),
  );
  return result == true;
}

class MarketingWalkthroughSheet extends StatefulWidget {
  const MarketingWalkthroughSheet({
    super.key,
    required this.origin,
    required this.usage,
    this.imageBuilder,
    this.trigger = 'manual',
  });

  final String origin;
  final StagingUsage usage;
  final ImageProvider Function(String url)? imageBuilder;
  final String trigger;

  @override
  State<MarketingWalkthroughSheet> createState() =>
      _MarketingWalkthroughSheetState();
}

class _MarketingWalkthroughSheetState extends State<MarketingWalkthroughSheet> {
  int _roomIndex = 0;
  double _split = 0.5;
  final Set<int> _viewed = {0};
  bool _prefetched = false;

  int _heroCacheWidth(BuildContext context) =>
      (MediaQuery.sizeOf(context).width * MediaQuery.devicePixelRatioOf(context))
          .round()
          .clamp(320, 1200);

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_prefetched) return;
    _prefetched = true;
    final base = widget.origin.endsWith('/')
        ? widget.origin.substring(0, widget.origin.length - 1)
        : widget.origin;
    final width = _heroCacheWidth(context);
    for (final spec in kMarketingDemoRooms) {
      for (final suffix in const ['before', 'after']) {
        unawaited(
          precacheImage(
            _imageFor('$base/marketing-demo/${spec.slug}-$suffix.jpg', cacheWidth: width),
            context,
          ).catchError((_) {}),
        );
      }
    }
  }

  ImageProvider _imageFor(String url, {int? cacheWidth}) =>
      widget.imageBuilder?.call(url) ??
      ResizeImage.resizeIfNeeded(cacheWidth, null, StoredNetworkImage(url));

  void _finish(bool startCampaign) {
    ProductEvents.current?.recordAction('marketing_walkthrough_completed', {
      'slidesViewed': _viewed.length,
      'action': startCampaign ? 'start_campaign' : 'dismiss',
    });
    Navigator.of(context).pop(startCampaign);
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final heroCacheWidth = _heroCacheWidth(context);
    final base = widget.origin.endsWith('/')
        ? widget.origin.substring(0, widget.origin.length - 1)
        : widget.origin;
    final spec = kMarketingDemoRooms[_roomIndex];
    final beforeUrl = '$base/marketing-demo/${spec.slug}-before.jpg';
    final afterUrl = '$base/marketing-demo/${spec.slug}-after.jpg';

    final ctaLabel = widget.usage.unlimited
        ? 'Start a marketing campaign'
        : widget.usage.isTrial && widget.usage.remaining > 0
        ? t.stagingTryOwnPhotoFree(widget.usage.remaining)
        : 'Start a marketing campaign';

    return SafeArea(
      top: false,
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.sizeOf(context).height * 0.90,
        ),
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'MARKETING WALKTHROUGH',
                          style: text.labelSmall?.copyWith(
                            color: kivilo.accent,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 0.7,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Stage messy rooms to true scale',
                          style: text.titleLarge?.copyWith(
                            color: kivilo.ink,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    tooltip: 'Close',
                    onPressed: () => _finish(false),
                    icon: Icon(Icons.close, color: kivilo.inkSecondary),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    for (var i = 0; i < kMarketingDemoRooms.length; i++) ...[
                      if (i > 0) const SizedBox(width: 8),
                      _WalkthroughRoomPill(
                        label: kMarketingDemoRooms[i].label,
                        selected: i == _roomIndex,
                        onTap: () {
                          HapticFeedback.selectionClick();
                          setState(() {
                            _roomIndex = i;
                            _split = 0.5;
                            _viewed.add(i);
                          });
                          ProductEvents.current?.recordAction(
                            'marketing_walkthrough_viewed',
                            {'trigger': widget.trigger, 'slide': i},
                          );
                        },
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: 6),
              BeforeAfterComparisonViewer(
                beforeImage: _imageFor(beforeUrl, cacheWidth: heroCacheWidth),
                afterImage: _imageFor(afterUrl, cacheWidth: heroCacheWidth),
                beforeLabel: spec.beforeLabel,
                afterLabel: spec.afterLabel,
                split: _split,
                onSplitChanged: (next) => setState(() => _split = next),
              ),
              const SizedBox(height: 8),
              AnimatedSwitcher(
                duration: MediaQuery.disableAnimationsOf(context)
                    ? Duration.zero
                    : const Duration(milliseconds: 160),
                child: Text(
                  '${spec.propertyType}: ${spec.caption}',
                  key: ValueKey(spec.slug),
                  style: text.bodySmall?.copyWith(
                    color: kivilo.inkSecondary,
                    height: 1.35,
                  ),
                ),
              ),
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 10,
                ),
                decoration: BoxDecoration(
                  color: kivilo.surfaceRaised,
                  borderRadius: BorderRadius.circular(16),
                ),
                child: const Column(
                  children: [
                    _MiniBenefitRow(
                      icon: Icons.photo_outlined,
                      title: 'Stage & brighten in 10 seconds',
                      body:
                          'Free HDR lighting polish, 4 SG furnishing styles, plus Declutter and Blue sky & twilight.',
                    ),
                    SizedBox(height: 8),
                    _MiniBenefitRow(
                      icon: Icons.notes_outlined,
                      title: 'Auto-write copy, MRT & 1 km schools',
                      body:
                          'Portal-ready headlines, amenities, CEA mark, and tracked listing links.',
                    ),
                    SizedBox(height: 8),
                    _MiniBenefitRow(
                      icon: Icons.share_outlined,
                      title: 'Prove every landlord lead',
                      body:
                          'Track views and portal enquiries per unit on one calm screen.',
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 10),
              FilledButton(
                onPressed: () => _finish(true),
                child: Text(ctaLabel),
              ),
              const SizedBox(height: 4),
              TextButton(
                onPressed: () => _finish(false),
                child: Text(
                  'Not now',
                  style: TextStyle(color: kivilo.inkSecondary),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _WalkthroughRoomPill extends StatelessWidget {
  const _WalkthroughRoomPill({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(99),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 44),
          child: Center(
            widthFactor: 1,
            child: AnimatedContainer(
              duration: reduceMotion
                  ? Duration.zero
                  : const Duration(milliseconds: 160),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              decoration: BoxDecoration(
                color: selected ? kivilo.pillActiveBg : kivilo.pillIdleBg,
                borderRadius: BorderRadius.circular(99),
              ),
              child: Text(
                label,
                style: Theme.of(context).textTheme.labelMedium?.copyWith(
                  color: selected ? kivilo.pillActiveFg : kivilo.pillIdleFg,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _MiniBenefitRow extends StatelessWidget {
  const _MiniBenefitRow({
    required this.icon,
    required this.title,
    required this.body,
  });

  final IconData icon;
  final String title;
  final String body;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: 30,
          height: 30,
          decoration: BoxDecoration(
            color: kivilo.roseBlush,
            borderRadius: BorderRadius.circular(9),
          ),
          child: Icon(icon, size: 17, color: kivilo.accent),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                  color: kivilo.ink,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 1),
              Text(
                body,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: kivilo.inkSecondary,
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
