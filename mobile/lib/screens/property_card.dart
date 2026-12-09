import 'package:flutter/material.dart';

import '../models/property_work.dart';
import '../services/photo_cache.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_theme.dart';
import 'property_screen.dart';

/// Editorial property row in the portfolio list: 4:3 cover, street-first title,
/// compact stage badge, concise metric, tabular lease countdown and attention pills.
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
    final dark = Theme.of(context).brightness == Brightness.dark;
    final currentTime = now ?? DateTime.now();
    final trashed = property.state == 'TRASHED';
    final archived = !trashed && property.state == 'ARCHIVED';
    final effectiveStage = trashed ? 'ENDED' : property.stage;
    final (stageColor, stageBgColor) = propertyStageColors(
      effectiveStage,
      palette: kivilo,
    );

    final (stageBadgeLabel, stageFg, stageBg) = trashed
        ? ('Deleted', kivilo.inkSecondary, kivilo.surface)
        : archived
        ? ('Archived', kivilo.inkSecondary, kivilo.surface)
        : property.listingPublished
        ? ('Live', kivilo.green, kivilo.greenSoft)
        : (
            _stageBadgeLabel(effectiveStage, property.stageLabel),
            stageColor,
            stageBgColor,
          );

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

    final attention = property.attention;
    final attentionEntries = <({IconData icon, String label})>[
      if (attention.openRepairs > 0)
        (
          icon: Icons.build_outlined,
          label: attention.openRepairs == 1
              ? '1 open repair'
              : '${attention.openRepairs} open repairs',
        ),
      if (attention.pendingUpdates > 0)
        (
          icon: Icons.description_outlined,
          label: attention.pendingUpdates == 1
              ? '1 update to acknowledge'
              : '${attention.pendingUpdates} updates to acknowledge',
        ),
      if (attention.depositAnswersMissing > 0)
        (
          icon: Icons.handshake_outlined,
          label: attention.depositAnswersMissing == 1
              ? 'Deposit: 1 answer pending'
              : 'Deposit: ${attention.depositAnswersMissing} answers pending',
        ),
    ];

    final detail = _rowDetail(
      property: property,
      effectiveStage: effectiveStage,
      trashed: trashed,
      archived: archived,
      attentionEntries: attentionEntries,
    );

    final microPills = <Widget>[
      if (!detail.consumedAttention)
        for (final entry in attentionEntries)
          _MicroPill(
            icon: entry.icon,
            label: entry.label,
            foreground: kivilo.amber,
            background: kivilo.amberSoft,
          ),
    ];

    final largeText = MediaQuery.textScalerOf(context).scale(14) >= 21;
    final mutedInk = dark ? const Color(0xFFA1A1AA) : kivilo.inkSecondary;

    final stageBadge = Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2.5),
      decoration: BoxDecoration(
        color: stageBg,
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(
        stageBadgeLabel,
        style: text.labelSmall?.copyWith(
          color: stageFg,
          fontWeight: FontWeight.w700,
        ),
      ),
    );

    final detailText = detail.text == null
        ? null
        : Text(
            detail.text!,
            maxLines: largeText ? 2 : 1,
            overflow: TextOverflow.ellipsis,
            style: text.bodySmall?.copyWith(
              fontSize: 13,
              color: detail.urgent ? kivilo.amber : mutedInk,
              fontWeight: FontWeight.w500,
              height: 1.2,
            ),
          );

    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 13),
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
                            propertyDisplayAddress(property.address),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: text.titleMedium?.copyWith(color: kivilo.ink),
                          ),
                        ),
                        if (lease != null && !largeText) ...[
                          const SizedBox(width: 8),
                          Text(
                            lease.label,
                            style: text.bodySmall?.copyWith(
                              color: lease.urgent
                                  ? kivilo.amber
                                  : kivilo.inkSecondary,
                              fontWeight: FontWeight.w500,
                              fontFeatures: const [
                                FontFeature.tabularFigures(),
                              ],
                            ),
                          ),
                        ],
                      ],
                    ),
                    if (lease != null && largeText) ...[
                      const SizedBox(height: 2),
                      Text(
                        lease.label,
                        style: text.bodySmall?.copyWith(
                          color: lease.urgent
                              ? kivilo.amber
                              : kivilo.inkSecondary,
                          fontWeight: FontWeight.w600,
                          fontFeatures: const [FontFeature.tabularFigures()],
                        ),
                      ),
                    ],
                    const SizedBox(height: 6),
                    if (largeText)
                      Wrap(
                        spacing: 8,
                        runSpacing: 4,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          stageBadge,
                          ?detailText,
                        ],
                      )
                    else
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.center,
                        children: [
                          stageBadge,
                          if (detailText != null) ...[
                            const SizedBox(width: 8),
                            Expanded(child: detailText),
                          ],
                        ],
                      ),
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

/// Strips redundant country and postcode suffixes (e.g. `, Singapore 322141`)
/// when the street prefix stays clearly identifiable on its own.
String propertyDisplayAddress(String address) {
  final stripped = address
      .replaceFirst(
        RegExp(
          r',\s*(?:Singapore(?:\s+\d{5,6})?|Malaysia(?:\s+\d{5})?)$',
          caseSensitive: false,
        ),
        '',
      )
      .trim();
  return stripped.length >= 4 ? stripped : address;
}

String _stageBadgeLabel(String stage, String fallback) => switch (stage) {
  'PRE_LEASE' => 'Ready to lease',
  'CHECK_IN' || 'CHECK_IN_IN_PROGRESS' || 'CHECK_IN_AWAITING' => 'Check-in',
  'RUNNING' => 'Running',
  'CHECK_OUT_DUE' => 'Check-out due',
  'CHECK_OUT' || 'CHECK_OUT_IN_PROGRESS' || 'CHECK_OUT_AWAITING' => 'Check-out',
  'ENDED' => 'Ended',
  _ => fallback,
};

({String? text, bool urgent, bool consumedAttention}) _rowDetail({
  required PropertyWorkItem property,
  required String effectiveStage,
  required bool trashed,
  required bool archived,
  required List<({IconData icon, String label})> attentionEntries,
}) {
  if (trashed) {
    return (text: 'Recently deleted', urgent: false, consumedAttention: false);
  }
  if (archived) {
    return (
      text: property.stageLabel,
      urgent: false,
      consumedAttention: false,
    );
  }
  if (property.listingPublished) {
    final views =
        '${property.listingViews} ${property.listingViews == 1 ? 'view' : 'views'}';
    final enquiries = property.listingEnquiries > 0
        ? ', ${property.listingEnquiries} ${property.listingEnquiries == 1 ? 'enquiry' : 'enquiries'}'
        : '';
    return (
      text: '$views$enquiries',
      urgent: false,
      consumedAttention: false,
    );
  }
  final nextStep = property.nextStep;
  switch (effectiveStage) {
    case 'PRE_LEASE':
      if (property.marketingPhotoCount > 0) {
        return (
          text:
              '${property.marketingPhotoCount} ${property.marketingPhotoCount == 1 ? 'photo' : 'photos'} ready',
          urgent: false,
          consumedAttention: false,
        );
      }
      if (nextStep == null ||
          nextStep == 'Add marketing photos, tenancy, or check-in') {
        return (
          text: 'Add photos or tenancy',
          urgent: false,
          consumedAttention: false,
        );
      }
      return (
        text: nextStep.replaceAll(' · ', ', '),
        urgent: false,
        consumedAttention: false,
      );
    case 'CHECK_IN':
    case 'CHECK_IN_IN_PROGRESS':
    case 'CHECK_OUT':
    case 'CHECK_OUT_IN_PROGRESS':
      final match = RegExp(
        r'^(?:Check-in|Check-out):\s*(\d+)\s+of\s+(\d+)\s+rooms?\s+reviewed$',
        caseSensitive: false,
      ).firstMatch(nextStep ?? '');
      if (match != null) {
        final reviewed = match.group(1)!;
        final total = match.group(2)!;
        return (
          text: '$reviewed of $total ${total == '1' ? 'room' : 'rooms'}',
          urgent: false,
          consumedAttention: false,
        );
      }
      if (RegExp(
        r'^(?:Check-in|Check-out)\s+started,\s*no rooms yet$',
        caseSensitive: false,
      ).hasMatch(nextStep ?? '')) {
        return (text: 'No rooms yet', urgent: false, consumedAttention: false);
      }
      return (
        text: nextStep != null && nextStep != property.stageLabel
            ? nextStep.replaceAll(' · ', ', ')
            : null,
        urgent: false,
        consumedAttention: false,
      );
    case 'CHECK_IN_AWAITING':
    case 'CHECK_OUT_AWAITING':
      return (
        text: (nextStep ?? 'Awaiting signatures').replaceAll(' · ', ', '),
        urgent: false,
        consumedAttention: false,
      );
    case 'CHECK_OUT_DUE':
      if (nextStep == null) {
        return (text: null, urgent: false, consumedAttention: false);
      }
      final trimmed = nextStep
          .replaceFirst(RegExp(r'^Check-out\s+', caseSensitive: false), '')
          .trim();
      final detail = trimmed.isEmpty
          ? null
          : '${trimmed[0].toUpperCase()}${trimmed.substring(1)}'.replaceAll(
              ' · ',
              ', ',
            );
      return (text: detail, urgent: false, consumedAttention: false);
    default:
      if (nextStep != null && nextStep != property.stageLabel) {
        return (
          text: nextStep.replaceAll(' · ', ', '),
          urgent: false,
          consumedAttention: false,
        );
      }
      if (attentionEntries.length == 1) {
        return (
          text: attentionEntries.single.label,
          urgent: true,
          consumedAttention: true,
        );
      }
      if (effectiveStage == 'RUNNING' && property.tenant.isNotEmpty) {
        return (text: property.tenant, urgent: false, consumedAttention: false);
      }
      return (text: null, urgent: false, consumedAttention: false);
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
  return (label: '$months mo left', urgent: false);
}

class _MicroPill extends StatelessWidget {
  const _MicroPill({
    required this.icon,
    required this.label,
    required this.foreground,
    required this.background,
  });

  final IconData icon;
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
        Icon(icon, size: 13, color: foreground),
        const SizedBox(width: 4),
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

  static const _width = 72.0;
  static const _height = 54.0;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final tint = _monogramTint(seed, dark: dark);
    final placeholder = Container(
      width: _width,
      height: _height,
      decoration: BoxDecoration(
        color: tint.bg,
        borderRadius: BorderRadius.circular(12),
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
    if (url == null) return placeholder;

    final photoRingColor = dark
        ? Colors.white.withValues(alpha: 0.12)
        : Colors.black.withValues(alpha: 0.07);
    return Container(
      width: _width,
      height: _height,
      foregroundDecoration: BoxDecoration(
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: photoRingColor, width: 1),
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(12),
        child: Image(
          image: ResizeImage.resizeIfNeeded(
            (_width * MediaQuery.devicePixelRatioOf(context)).round(),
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
