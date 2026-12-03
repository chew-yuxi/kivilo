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
    final hasAttention =
        attention.openRepairs > 0 ||
        attention.pendingUpdates > 0 ||
        attention.depositAnswersMissing > 0 ||
        property.stage == 'CHECK_IN_AWAITING' ||
        property.stage == 'CHECK_OUT_AWAITING' ||
        property.stage == 'CHECK_OUT_DUE';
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
          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 13),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              _Cover(url: property.coverUrl, hasAttention: hasAttention),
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
                              fontSize: 17,
                              letterSpacing: -0.25,
                            ),
                          ),
                        ),
                        if (lease != null && !largeText) ...[
                          const SizedBox(width: 8),
                          Text(
                            lease.label,
                            style: text.bodySmall?.copyWith(
                              fontSize: 13,
                              color: lease.urgent
                                  ? kivilo.amber
                                  : kivilo.inkSecondary,
                              fontWeight: FontWeight.w600,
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
                        fontSize: 14.5,
                        color: stageColor,
                        fontWeight: FontWeight.w600,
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
                          color: kivilo.inkSecondary,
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

class _Cover extends StatelessWidget {
  const _Cover({required this.url, required this.hasAttention});
  final String? url;
  final bool hasAttention;

  static const _size = 56.0;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final placeholder = ColoredBox(
      color: kivilo.surface,
      child: Center(
        child: Icon(Icons.home_outlined, size: 22, color: kivilo.inkSubtle),
      ),
    );
    return Stack(
      clipBehavior: Clip.none,
      children: [
        ClipRRect(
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
        ),
        if (hasAttention)
          Positioned(
            right: -2,
            top: -2,
            child: Container(
              width: 11,
              height: 11,
              decoration: BoxDecoration(
                color: kivilo.ctaBg,
                shape: BoxShape.circle,
                border: Border.all(color: kivilo.canvas, width: 2),
              ),
            ),
          ),
      ],
    );
  }
}
