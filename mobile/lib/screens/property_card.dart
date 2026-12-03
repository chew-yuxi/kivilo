import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../models/property_work.dart';
import '../services/photo_cache.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_theme.dart';
import 'property_screen.dart';

/// One property in the portfolio list: scannable at a glance with photo, stage
/// signal, tenant/team line, countdown and attention micro-pills.
class PropertyCard extends StatelessWidget {
  const PropertyCard({
    super.key,
    required this.property,
    required this.onTap,
    this.now,
  });

  final PropertyWorkItem property;
  final VoidCallback onTap;

  /// Fixed by tests.
  final DateTime? now;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final currentTime = now ?? DateTime.now();
    final trashed = property.state == 'TRASHED';
    final effectiveStage = trashed ? 'ENDED' : property.stage;
    final (stageColor, _) = propertyStageColors(
      effectiveStage,
      palette: kivilo,
    );
    final rawStep = property.nextStep ?? property.stageLabel;
    final step = trashed
        ? 'Recently deleted'
        : property.state == 'ARCHIVED'
        ? 'Archived · ${property.stageLabel}'
        : property.listingPublished && rawStep.startsWith('Listing live')
        ? property.stageLabel
        : rawStep;

    final lease = (!trashed &&
            property.stage != 'ENDED' &&
            property.startDate != null &&
            property.endDate != null)
        ? _leaseRemaining(
            start: DateTime.parse(property.startDate!),
            end: DateTime.parse(property.endDate!),
            now: currentTime,
          )
        : null;

    final metadata = [
      if (property.tenant.isNotEmpty) property.tenant,
      property.agencyName ?? t.workNoTeam,
      if (property.leadAgentName != null) property.leadAgentName!,
    ].join(' · ');

    final attention = property.attention;
    final microPills = <Widget>[
      if (attention.openRepairs > 0)
        _MicroPill(
          icon: Icons.build_outlined,
          label: attention.openRepairs == 1
              ? '1 open repair'
              : '${attention.openRepairs} open repairs',
          foreground: kivilo.amber,
          background: kivilo.amberSoft,
        ),
      if (attention.pendingUpdates > 0)
        _MicroPill(
          icon: Icons.description_outlined,
          label: attention.pendingUpdates == 1
              ? '1 update to acknowledge'
              : '${attention.pendingUpdates} updates to acknowledge',
          foreground: kivilo.amber,
          background: kivilo.amberSoft,
        ),
      if (attention.depositAnswersMissing > 0)
        _MicroPill(
          icon: Icons.handshake_outlined,
          label: attention.depositAnswersMissing == 1
              ? 'Deposit: 1 answer pending'
              : 'Deposit: ${attention.depositAnswersMissing} answers pending',
          foreground: kivilo.amber,
          background: kivilo.amberSoft,
        ),
      if (property.listingPublished)
        _MicroPill(
          dotColor: kivilo.green,
          label: [
            'Live',
            '${property.listingViews} ${property.listingViews == 1 ? 'view' : 'views'}',
            if (property.listingEnquiries > 0)
              '${property.listingEnquiries} ${property.listingEnquiries == 1 ? 'enquiry' : 'enquiries'}',
          ].join(' · '),
          foreground: kivilo.green,
          background: kivilo.greenSoft,
        )
      else if (property.stage == 'PRE_LEASE' && property.marketingPhotoCount > 0)
        _MicroPill(
          icon: Icons.photo_camera_outlined,
          label:
              '${property.marketingPhotoCount} ${property.marketingPhotoCount == 1 ? 'photo' : 'photos'}',
          foreground: kivilo.accent,
          background: kivilo.roseBlush,
        ),
    ];

    final largeText = MediaQuery.textScalerOf(context).scale(14) >= 21;

    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 14),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              _Cover(
                url: property.coverUrl,
                address: property.address,
                seed: '${property.id}|${property.address}',
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.baseline,
                      textBaseline: TextBaseline.alphabetic,
                      children: [
                        Expanded(
                          child: Text(
                            property.address,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: text.titleMedium?.copyWith(
                              fontSize: 16.5,
                              fontWeight: FontWeight.w600,
                              color: kivilo.ink,
                              letterSpacing: -0.25,
                            ),
                          ),
                        ),
                        if (lease != null && !largeText) ...[
                          const SizedBox(width: 8),
                          Text(
                            lease.label,
                            style: text.bodySmall?.copyWith(
                              fontSize: 13.5,
                              color: lease.urgent
                                  ? kivilo.amber
                                  : kivilo.inkSecondary,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ],
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(
                      step,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: text.bodyMedium?.copyWith(
                        fontSize: 14,
                        color: stageColor,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                    if (metadata.isNotEmpty) ...[
                      const SizedBox(height: 2),
                      Text(
                        metadata,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: text.bodySmall?.copyWith(
                          fontSize: 13,
                          fontWeight: FontWeight.w400,
                          color: kivilo.inkSubtle,
                        ),
                      ),
                    ],
                    if (lease != null && largeText) ...[
                      const SizedBox(height: 2),
                      Text(
                        lease.label,
                        style: text.bodySmall?.copyWith(
                          color: lease.urgent
                              ? kivilo.amber
                              : kivilo.inkSecondary,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                    if (microPills.isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Wrap(spacing: 6, runSpacing: 4, children: microPills),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

({String label, bool urgent}) _leaseRemaining({
  required DateTime start,
  required DateTime end,
  required DateTime now,
}) {
  if (now.isBefore(start)) {
    return (
      label: 'Starts ${shortDate(start.toIso8601String())}',
      urgent: false,
    );
  }
  if (!now.isBefore(end)) {
    return (label: 'Ended ${shortDate(end.toIso8601String())}', urgent: false);
  }
  final days = end.difference(now).inDays;
  if (days == 0) return (label: 'Ends today', urgent: true);
  if (days < 60) {
    return (
      label: days == 1 ? '1 day left' : '$days days left',
      urgent: days <= 30,
    );
  }
  final months = days ~/ 30;
  return (label: '$months months left', urgent: false);
}

class _MicroPill extends StatelessWidget {
  const _MicroPill({
    this.icon,
    this.dotColor,
    required this.label,
    required this.foreground,
    required this.background,
  });

  final IconData? icon;
  final Color? dotColor;
  final String label;
  final Color foreground;
  final Color background;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
    decoration: BoxDecoration(
      color: background,
      borderRadius: BorderRadius.circular(8),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (icon != null) ...[
          Icon(icon, size: 13, color: foreground),
          const SizedBox(width: 4),
        ] else if (dotColor != null) ...[
          Container(
            width: 6,
            height: 6,
            decoration: BoxDecoration(color: dotColor, shape: BoxShape.circle),
          ),
          const SizedBox(width: 5),
        ],
        Flexible(
          child: Text(
            label,
            style: Theme.of(context).textTheme.labelSmall?.copyWith(
              color: foreground,
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
      ],
    ),
  );
}

/// A property's next step in its stage colour, then what is waiting on someone. Shared
/// with [PropertyScreen], so the property page keeps full vertical badges.
class PropertyNextStep extends StatelessWidget {
  const PropertyNextStep({
    super.key,
    required this.stage,
    required this.label,
    required this.attention,
  });

  final String stage;
  final String label;
  final PropertyAttention attention;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final (color, _) = propertyStageColors(stage, palette: kivilo);
    final badges = [
      if (attention.openRepairs > 0)
        (
          Icons.build_outlined,
          attention.openRepairs == 1
              ? '1 open repair'
              : '${attention.openRepairs} open repairs',
        ),
      if (attention.pendingUpdates > 0)
        (
          Icons.description_outlined,
          attention.pendingUpdates == 1
              ? '1 update to acknowledge'
              : '${attention.pendingUpdates} updates to acknowledge',
        ),
      if (attention.depositAnswersMissing > 0)
        (
          Icons.handshake_outlined,
          attention.depositAnswersMissing == 1
              ? 'Deposit: 1 answer pending'
              : 'Deposit: ${attention.depositAnswersMissing} answers pending',
        ),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: DecoratedBox(
                decoration: BoxDecoration(color: color, shape: BoxShape.circle),
                child: const SizedBox.square(dimension: 8),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                label,
                style: text.bodyMedium?.copyWith(
                  color: color,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
        if (badges.isNotEmpty) ...[
          const SizedBox(height: 10),
          Wrap(
            spacing: 14,
            runSpacing: 6,
            children: [
              for (final (icon, badge) in badges)
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(icon, size: 16, color: kivilo.amber),
                    const SizedBox(width: 4),
                    Flexible(
                      child: Text(
                        badge,
                        style: text.bodySmall?.copyWith(
                          color: kivilo.amber,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                ),
            ],
          ),
        ],
      ],
    );
  }
}

/// Builds a 2-character architectural monogram from a property address
/// (e.g. "Martin Modern #09-01" -> "MM", "8 Farrer Road, Singapore" -> "FR").
String propertyMonogram(String address) {
  final cleaned = address.replaceAll(
    RegExp(
      r'#[\w-]+|\b\d+[A-Za-z]?\b|\b(unit|blk|block|no)\b\.?',
      caseSensitive: false,
    ),
    ' ',
  );
  final words = RegExp(
    r'[A-Za-z]+',
  ).allMatches(cleaned).map((m) => m.group(0)!).toList();
  const trailingCountries = {'singapore', 'sg', 'malaysia', 'my'};
  while (words.length > 1 &&
      trailingCountries.contains(words.last.toLowerCase())) {
    words.removeLast();
  }
  if (words.length >= 2) {
    return '${words[0][0]}${words[1][0]}'.toUpperCase();
  }
  if (words.length == 1) {
    final word = words.first;
    return (word.length >= 2 ? word.substring(0, 2) : word).toUpperCase();
  }
  final digits = RegExp(
    r'[0-9]+',
  ).allMatches(address).map((m) => m.group(0)!).join();
  if (digits.isNotEmpty) {
    return digits.length >= 2 ? digits.substring(0, 2) : digits;
  }
  return 'K';
}

({Color bg, Color fg, Color border}) _monogramTint(
  String seed, {
  required bool dark,
}) {
  const darkPalette = [
    (bg: Color(0xFF2B1722), fg: Color(0xFFF59BC0), border: Color(0x33F59BC0)),
    (bg: Color(0xFF1A1D2E), fg: Color(0xFFA5B4FC), border: Color(0x33A5B4FC)),
    (bg: Color(0xFF13261E), fg: Color(0xFF6EE7B7), border: Color(0x336EE7B7)),
    (bg: Color(0xFF292013), fg: Color(0xFFFCD34D), border: Color(0x33FCD34D)),
    (bg: Color(0xFF14242E), fg: Color(0xFF7DD3FC), border: Color(0x337DD3FC)),
    (bg: Color(0xFF231A2E), fg: Color(0xFFC4B5FD), border: Color(0x33C4B5FD)),
  ];
  const lightPalette = [
    (bg: Color(0xFFFDF2F8), fg: Color(0xFFBE185D), border: Color(0x26BE185D)),
    (bg: Color(0xFFEEF2FF), fg: Color(0xFF4338CA), border: Color(0x264338CA)),
    (bg: Color(0xFFECFDF5), fg: Color(0xFF047857), border: Color(0x26047857)),
    (bg: Color(0xFFFFFBEB), fg: Color(0xFFB45309), border: Color(0x26B45309)),
    (bg: Color(0xFFF0F9FF), fg: Color(0xFF0369A1), border: Color(0x260369A1)),
    (bg: Color(0xFFF5F3FF), fg: Color(0xFF6D28D9), border: Color(0x266D28D9)),
  ];
  var hash = 0;
  for (final code in seed.codeUnits) {
    hash = (hash * 31 + code) & 0x7FFFFFFF;
  }
  final palette = dark ? darkPalette : lightPalette;
  return palette[hash % palette.length];
}

class _Cover extends StatelessWidget {
  const _Cover({required this.url, required this.address, required this.seed});
  final String? url;
  final String address;
  final String seed;

  static const _size = 48.0;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final tint = _monogramTint(seed, dark: dark);
    final placeholder = Container(
      decoration: BoxDecoration(
        color: tint.bg,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: tint.border, width: 1),
      ),
      alignment: Alignment.center,
      child: Text(
        propertyMonogram(address),
        style: TextStyle(
          color: tint.fg,
          fontSize: 16,
          fontWeight: FontWeight.w700,
          letterSpacing: -0.4,
          height: 1,
        ),
      ),
    );
    return ClipRRect(
      borderRadius: BorderRadius.circular(14),
      child: SizedBox.square(
        dimension: _size,
        child: url == null
            ? placeholder
            : Image(
                image: ResizeImage.resizeIfNeeded(
                  (_size * MediaQuery.devicePixelRatioOf(context)).round(),
                  null,
                  StoredNetworkImage(url!),
                ),
                fit: BoxFit.cover,
                gaplessPlayback: true,
                errorBuilder: (_, _, _) => placeholder,
              ),
      ),
    );
  }
}
