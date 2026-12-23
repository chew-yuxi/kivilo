import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../models/listing.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_icons.dart';
import '../ui/kivilo_theme.dart';

/// Card fill inside modal drawers: stepped above `#141416` dark drawers and
/// softly recessed against `#FFFFFF` light drawers.
Color blastDrawerCardBg(BuildContext context, KiviloPalette kivilo) =>
    Theme.of(context).brightness == Brightness.dark
    ? kivilo.surfaceRaised
    : kivilo.surface;

/// Recessed control fill inside drawer cards and amber callout cards so text
/// fields and buttons never blend into their parent surface in Dark or Light.
Color blastDrawerInnerControlBg(BuildContext context, KiviloPalette kivilo) =>
    Theme.of(context).brightness == Brightness.dark
    ? kivilo.surface
    : kivilo.canvas;

ButtonStyle blastInnerOutlinedButtonStyle(
  BuildContext context, {
  EdgeInsetsGeometry? padding,
  Size? minimumSize,
}) {
  final kivilo = context.kivilo;
  return OutlinedButton.styleFrom(
    backgroundColor: blastDrawerInnerControlBg(context, kivilo),
    side: BorderSide(color: kivilo.hairline),
    padding: padding,
    minimumSize: minimumSize,
  );
}

ButtonStyle blastInnerTextButtonStyle(
  BuildContext context, {
  EdgeInsetsGeometry? padding,
  Size? minimumSize,
}) {
  final kivilo = context.kivilo;
  return TextButton.styleFrom(
    backgroundColor: blastDrawerInnerControlBg(context, kivilo),
    side: BorderSide(color: kivilo.hairline),
    padding: padding,
    minimumSize: minimumSize,
  );
}

ButtonStyle blastInnerDangerOutlinedStyle(BuildContext context) {
  final kivilo = context.kivilo;
  return kiviloDangerOutlinedStyle(context).copyWith(
    backgroundColor: WidgetStatePropertyAll(
      blastDrawerInnerControlBg(context, kivilo),
    ),
  );
}

InputDecoration blastInnerInputDecoration(
  BuildContext context, {
  required String labelText,
  String? hintText,
  String? helperText,
  String? errorText,
  int? errorMaxLines,
  Widget? suffixIcon,
}) {
  final kivilo = context.kivilo;
  final border = OutlineInputBorder(
    borderRadius: BorderRadius.circular(14),
    borderSide: BorderSide(color: kivilo.hairline),
  );
  return InputDecoration(
    labelText: labelText,
    hintText: hintText,
    helperText: helperText,
    errorText: errorText,
    errorMaxLines: errorMaxLines,
    suffixIcon: suffixIcon,
    filled: true,
    fillColor: blastDrawerInnerControlBg(context, kivilo),
    border: border,
    enabledBorder: border,
  );
}

/// Strictly validates a callable phone number string.
/// Strips spaces, hyphens, parentheses, and an optional leading `+`, then
/// requires only digits with length 8..15. Returns null for notes or emails.
String? extractCallablePhone(String raw) {
  final trimmed = raw.trim();
  if (trimmed.isEmpty || trimmed.contains('@')) return null;
  var stripped = trimmed.replaceAll(RegExp(r'[\s\-()]'), '');
  if (stripped.startsWith('+')) {
    stripped = stripped.substring(1);
  }
  if (!RegExp(r'^[0-9]+$').hasMatch(stripped)) return null;
  if (stripped.length < 8 || stripped.length > 15) return null;
  return stripped;
}

/// Formats an enquiry timestamp cleanly for list rows.
String formatEnquiryTimestamp(String raw, {DateTime? now}) {
  final parsed = DateTime.tryParse(raw.trim())?.toLocal();
  if (parsed == null) return '';
  final ref = (now ?? DateTime.now()).toLocal();
  final diff = ref.difference(parsed);
  if (diff.isNegative || diff.inDays >= 2) {
    return shortDate(raw);
  }
  if (diff.inMinutes < 1) return 'Just now';
  if (diff.inHours < 1) return '${diff.inMinutes}m ago';
  if (diff.inHours < 24) return '${diff.inHours}h ago';
  return 'Yesterday';
}

/// Clean display label for a portal (splits parenthetical subtitles like SRX sync).
({String name, String? subtitle}) formatPortalTitle(ListingPlacement placement) =>
    switch (placement.channelKey) {
      '99co' => (name: '99.co', subtitle: 'Syncs to SRX'),
      'propertyguru_my' => (name: 'PropertyGuru MY', subtitle: null),
      _ => (name: placement.label, subtitle: null),
    };

/// Shared honest portal/channel status pill used in both the tray and main list.
class PortalStatusPill extends StatelessWidget {
  const PortalStatusPill({
    super.key,
    required this.status,
    this.onSurface = false,
  });

  final String status;
  final bool onSurface;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final neutralBg = isDark
        ? kivilo.surfaceRaised
        : (onSurface ? kivilo.canvas : kivilo.surface);
    final (label, bg, fg, isNeutral) = switch (status) {
      'LIVE' => ('Posted', kivilo.greenSoft, kivilo.green, false),
      'OPENED' => ('Opened', neutralBg, kivilo.ink, true),
      'UPDATE_REQUIRED' => ('Needs update', kivilo.amberSoft, kivilo.amber, false),
      'REMOVAL_REQUIRED' => ('Take down', kivilo.redSoft, kivilo.red, false),
      'REMOVED' => ('Removed', neutralBg, kivilo.inkSecondary, true),
      _ => ('Not posted', neutralBg, kivilo.inkSecondary, true),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(99),
        border: isNeutral ? Border.all(color: kivilo.hairline) : null,
      ),
      child: Text(
        label,
        style: text.labelSmall?.copyWith(color: fg, fontWeight: FontWeight.w700),
      ),
    );
  }
}

// =============================================================================
// Closed State Banner (Inline Confirmation)
// =============================================================================

class ClosedStateBanner extends StatelessWidget {
  const ClosedStateBanner({
    super.key,
    required this.data,
    required this.reasonLabel,
    required this.removalRequiredPlacements,
    required this.updatingPlacementKey,
    required this.confirmRestartInline,
    required this.onOpenPortal,
    required this.onOpenExternal,
    required this.onConfirmRemoved,
    required this.onCopyRemovalMessage,
    required this.onTapStartNewListing,
    required this.onCancelRestart,
  });

  final PropertyListingWorkspace data;
  final String reasonLabel;
  final List<ListingPlacement> removalRequiredPlacements;
  final String? updatingPlacementKey;
  final bool confirmRestartInline;
  final ValueChanged<ListingPlacement> onOpenPortal;
  final ValueChanged<String> onOpenExternal;
  final ValueChanged<ListingPlacement> onConfirmRemoved;
  final VoidCallback onCopyRemovalMessage;
  final VoidCallback onTapStartNewListing;
  final VoidCallback onCancelRestart;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final count = removalRequiredPlacements.length;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: kivilo.amberSoft,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(Icons.flag_outlined, size: 20, color: kivilo.amber),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Stopped advertising: $reasonLabel',
                      style: text.titleSmall?.copyWith(color: kivilo.amber),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      data.listing.closedAt != null
                          ? 'Kivilo links and partner links are closed (${shortDate(data.listing.closedAt!)}).'
                          : 'Kivilo links and partner links are closed.',
                      style: text.bodySmall?.copyWith(color: kivilo.ink),
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (count > 0) ...[
            const SizedBox(height: 12),
            Text(
              'Still needs removal ($count)',
              style: text.labelLarge?.copyWith(
                color: kivilo.ink,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
            const SizedBox(height: 8),
            for (final placement in removalRequiredPlacements) ...[
              Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: kivilo.surface,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      formatPortalTitle(placement).name,
                      style: text.titleSmall,
                    ),
                    if (placement.isSocial &&
                        placement.note != null &&
                        placement.note!.trim().isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(placement.note!.trim(), style: text.bodySmall),
                    ],
                    const SizedBox(height: 8),
                    KiviloButtonRow(
                      spacing: 8,
                      children: [
                        if (placement.isSocial) ...[
                          if (placement.externalUrl != null &&
                              placement.externalUrl!.trim().isNotEmpty)
                            OutlinedButton.icon(
                              style: blastInnerOutlinedButtonStyle(context),
                              onPressed: () =>
                                  onOpenExternal(placement.externalUrl!.trim()),
                              icon: const Icon(Icons.open_in_new, size: 16),
                              label: const Text('Open post'),
                            )
                          else if (placement.channelKey.startsWith(
                            'social:instagram',
                          ))
                            OutlinedButton.icon(
                              style: blastInnerOutlinedButtonStyle(context),
                              onPressed: () => onOpenExternal(
                                'https://www.instagram.com/',
                              ),
                              icon: const Icon(Icons.open_in_new, size: 16),
                              label: const Text('Open Instagram'),
                            ),
                        ] else
                          OutlinedButton.icon(
                            style: blastInnerOutlinedButtonStyle(context),
                            onPressed: () => onOpenPortal(placement),
                            icon: const Icon(Icons.open_in_new, size: 16),
                            label: const Text('Open portal'),
                          ),
                        OutlinedButton.icon(
                          style: blastInnerOutlinedButtonStyle(context),
                          onPressed: updatingPlacementKey != null
                              ? null
                              : () => onConfirmRemoved(placement),
                          icon: const Icon(
                            Icons.check_circle_outline,
                            size: 16,
                          ),
                          label: const Text('Confirm removed'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
            OutlinedButton.icon(
              style: blastInnerOutlinedButtonStyle(context),
              onPressed: onCopyRemovalMessage,
              icon: const KiviloCopyIcon(size: 16),
              label: const Text('Copy removal message'),
            ),
            const SizedBox(height: 8),
            Text(
              '$count unconfirmed removal${count == 1 ? '' : 's'} remaining. Unconfirmed portal and Instagram removals stay tracked until confirmed.',
              style: text.bodySmall?.copyWith(
                color: kivilo.ink,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ],
          const SizedBox(height: 12),
          if (confirmRestartInline && count > 0)
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: kivilo.surface,
                borderRadius: BorderRadius.circular(14),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    '$count unconfirmed removal${count == 1 ? '' : 's'} remaining',
                    style: text.titleSmall,
                  ),
                  const SizedBox(height: 4),
                  Text(
                    '${removalRequiredPlacements.map((p) => formatPortalTitle(p).name).join(', ')} still need${count == 1 ? 's' : ''} removal confirmation. Unconfirmed removals stay tracked until confirmed.',
                    style: text.bodySmall,
                  ),
                  const SizedBox(height: 10),
                  KiviloButtonRow(
                    spacing: 8,
                    children: [
                      TextButton(
                        style: blastInnerTextButtonStyle(context),
                        onPressed: onCancelRestart,
                        child: const Text('Cancel'),
                      ),
                      FilledButton(
                        onPressed: onTapStartNewListing,
                        child: const Text('Continue anyway'),
                      ),
                    ],
                  ),
                ],
              ),
            )
          else
            FilledButton(
              onPressed: onTapStartNewListing,
              child: const Text('Start a new listing'),
            ),
        ],
      ),
    );
  }
}

// =============================================================================
// Permission Needed Card (Single Primary CTA)
// =============================================================================

class PermissionNeededCard extends StatelessWidget {
  const PermissionNeededCard({super.key, required this.onConfirmPermission});

  final VoidCallback onConfirmPermission;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: kivilo.amberSoft,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                Icons.warning_amber_outlined,
                size: 20,
                color: kivilo.amber,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      "Owner's permission needed",
                      style: text.titleSmall?.copyWith(color: kivilo.amber),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Confirm you hold written permission from the owner before sharing or posting this listing.',
                      style: text.bodySmall?.copyWith(color: kivilo.ink),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: onConfirmPermission,
            child: const Text("Confirm owner's permission"),
          ),
        ],
      ),
    );
  }
}

// =============================================================================
// Listing Header Card (Honest Status Badge + Single Primary CTA)
// =============================================================================

class ListingHeaderCard extends StatelessWidget {
  const ListingHeaderCard({
    super.key,
    required this.data,
    required this.preflight,
    required this.formattedPrice,
    required this.specsLine,
    required this.onEditDetails,
    required this.onPreview,
    required this.onPrimaryAction,
    this.authorityBlocked = false,
    this.hasUpdatesNeeded = false,
  });

  final PropertyListingWorkspace data;
  final ListingPreflight preflight;
  final String formattedPrice;
  final String specsLine;
  final VoidCallback onEditDetails;
  final VoidCallback? onPreview;
  final VoidCallback? onPrimaryAction;
  final bool authorityBlocked;
  final bool hasUpdatesNeeded;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final listing = data.listing;
    final heroUrl =
        data.showcasePhotos.firstOrNull?.url ??
        data.portalPhotos.firstOrNull?.url;

    final isDark = Theme.of(context).brightness == Brightness.dark;
    final isBareDraft =
        !listing.published &&
        listing.askingPrice == null &&
        (listing.description ?? '').trim().isEmpty;
    final needsSetup =
        !listing.published &&
        (!preflight.identityComplete ||
            !preflight.authorityVerified ||
            preflight.hasBlocker);

    final (statusLabel, statusBg, statusFg, statusBorder) = listing.isClosed
        ? ('Closed', kivilo.amberSoft, kivilo.amber, false)
        : authorityBlocked
        ? ('Finish setup', kivilo.amberSoft, kivilo.amber, false)
        : listing.published && hasUpdatesNeeded
        ? ('Updates needed', kivilo.amberSoft, kivilo.amber, false)
        : listing.published
        ? ('Live on Kivilo', kivilo.greenSoft, kivilo.green, false)
        : isBareDraft
        ? (
            'Draft',
            isDark ? kivilo.surfaceRaised : kivilo.canvas,
            kivilo.inkSecondary,
            true,
          )
        : needsSetup
        ? ('Finish setup', kivilo.amberSoft, kivilo.amber, false)
        : ('Ready to publish', kivilo.greenSoft, kivilo.green, false);

    final headlinePreview = (listing.portalHeadline?.trim().isNotEmpty == true)
        ? listing.portalHeadline!.trim()
        : listing.title.trim();

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: kivilo.surface,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: Container(
                  width: 56,
                  height: 56,
                  color: kivilo.surfaceRaised,
                  alignment: Alignment.center,
                  child: heroUrl != null && heroUrl.startsWith('http')
                      ? Image.network(
                          heroUrl,
                          width: 56,
                          height: 56,
                          fit: BoxFit.cover,
                          frameBuilder: kiviloImageFadeFrameBuilder,
                          errorBuilder: (_, _, _) => Icon(
                            Icons.home_outlined,
                            color: kivilo.inkSecondary,
                          ),
                        )
                      : Icon(Icons.home_outlined, color: kivilo.inkSecondary),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      spacing: 8,
                      runSpacing: 4,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 9,
                            vertical: 3,
                          ),
                          decoration: BoxDecoration(
                            color: statusBg,
                            borderRadius: BorderRadius.circular(99),
                            border: statusBorder
                                ? Border.all(color: kivilo.hairline)
                                : null,
                          ),
                          child: Text(
                            statusLabel,
                            style: text.labelSmall?.copyWith(
                              color: statusFg,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                        Text(
                          listing.listingType == 'SALE'
                              ? 'For Sale'
                              : 'For Rent',
                          style: text.labelSmall?.copyWith(
                            color: kivilo.inkSecondary,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      data.displayAddress,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: text.titleMedium,
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 10,
            runSpacing: 4,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                formattedPrice,
                style: text.titleLarge?.copyWith(
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
              if (specsLine.isNotEmpty)
                Text(
                  specsLine,
                  style: text.bodySmall?.copyWith(
                    color: kivilo.inkSecondary,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
            ],
          ),
          if (headlinePreview.isNotEmpty &&
              headlinePreview != data.displayAddress) ...[
            const SizedBox(height: 6),
            Text(
              headlinePreview,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
            ),
          ],
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              TextButton.icon(
                style: TextButton.styleFrom(
                  minimumSize: const Size(0, 42),
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
                onPressed: onEditDetails,
                icon: const Icon(Icons.edit_outlined, size: 16),
                label: const Text('Edit details'),
              ),
              if (onPreview != null)
                TextButton.icon(
                  style: kiviloTertiaryStyle(context).copyWith(
                    minimumSize: const WidgetStatePropertyAll(Size(0, 42)),
                    padding: const WidgetStatePropertyAll(
                      EdgeInsets.symmetric(horizontal: 12),
                    ),
                  ),
                  onPressed: onPreview,
                  icon: const Icon(Icons.visibility_outlined, size: 16),
                  label: Text(t.listingPreview),
                ),
            ],
          ),
          if (onPrimaryAction != null) ...[
            const SizedBox(height: 12),
            if (listing.published)
              FilledButton.icon(
                onPressed: onPrimaryAction,
                icon: KiviloWhatsAppIcon(size: 18, color: kivilo.ctaFg),
                label: const Text('Share on WhatsApp'),
              )
            else
              FilledButton(
                onPressed: onPrimaryAction,
                child: const Text('Review & publish'),
              ),
          ],
        ],
      ),
    );
  }
}

// =============================================================================
// Updates Needed Banner (Portals vs Social Strictly Separated)
// =============================================================================

class UpdatesNeededBanner extends StatelessWidget {
  const UpdatesNeededBanner({
    super.key,
    required this.portals,
    required this.socialPosts,
    required this.withdrawingSocialKey,
    required this.updatingPlacementKey,
    required this.onTapPortal,
    required this.onOpenSocialPost,
    required this.onWithdrawSocial,
    required this.onUpdatePlacement,
  });

  final List<ListingPlacement> portals;
  final List<ListingPlacement> socialPosts;
  final String? withdrawingSocialKey;
  final String? updatingPlacementKey;
  final ValueChanged<ListingPlacement> onTapPortal;
  final ValueChanged<String> onOpenSocialPost;
  final ValueChanged<ListingPlacement> onWithdrawSocial;
  final void Function(String channelKey, String status) onUpdatePlacement;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final total = portals.length + socialPosts.length;

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: kivilo.amberSoft,
        borderRadius: BorderRadius.circular(18),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                Icons.warning_amber_outlined,
                size: 18,
                color: kivilo.amber,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Listing details changed. $total live post${total == 1 ? '' : 's'} still show${total == 1 ? 's' : ''} earlier details.',
                  style: text.bodySmall?.copyWith(
                    color: kivilo.amber,
                    fontWeight: FontWeight.w600,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
              ),
            ],
          ),
          if (portals.isNotEmpty) ...[
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final portal in portals)
                  OutlinedButton(
                    style: blastInnerOutlinedButtonStyle(
                      context,
                      minimumSize: const Size(0, 40),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 8,
                      ),
                    ),
                    onPressed: () => onTapPortal(portal),
                    child: Text(
                      'Update ${formatPortalTitle(portal).name}',
                      softWrap: true,
                    ),
                  ),
              ],
            ),
          ],
          if (socialPosts.isNotEmpty) ...[
            const SizedBox(height: 10),
            for (final post in socialPosts)
              Builder(
                builder: (context) {
                  final isInstagram = post.channelKey.startsWith(
                    'social:instagram',
                  );
                  final url = post.externalUrl?.trim();
                  final hasUrl = url != null && url.isNotEmpty;
                  final busy =
                      withdrawingSocialKey != null ||
                      updatingPlacementKey != null;
                  return Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: kivilo.surface,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          isInstagram
                              ? '${post.label}: Edit or delete in Instagram'
                              : '${post.label}: Review or delete old post',
                          style: text.labelLarge,
                        ),
                        if (isInstagram) ...[
                          const SizedBox(height: 4),
                          Text(
                            'Delete in Instagram first, then mark deleted here.',
                            style: text.bodySmall,
                          ),
                        ],
                        const SizedBox(height: 8),
                        KiviloButtonRow(
                          spacing: 8,
                          children: [
                            if (isInstagram)
                              OutlinedButton.icon(
                                style: blastInnerOutlinedButtonStyle(context),
                                onPressed: () => onOpenSocialPost(
                                  hasUrl ? url : 'https://www.instagram.com/',
                                ),
                                icon: const Icon(Icons.open_in_new, size: 16),
                                label: const Text('Open Instagram'),
                              )
                            else if (hasUrl)
                              OutlinedButton.icon(
                                style: blastInnerOutlinedButtonStyle(context),
                                onPressed: () => onOpenSocialPost(url),
                                icon: const Icon(Icons.open_in_new, size: 16),
                                label: const Text('Open post'),
                              ),
                            OutlinedButton(
                              style: blastInnerOutlinedButtonStyle(context),
                              onPressed: busy
                                  ? null
                                  : () => onUpdatePlacement(
                                      post.channelKey,
                                      'LIVE',
                                    ),
                              child: const Text('Mark as updated'),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        if (isInstagram)
                          OutlinedButton(
                            style: blastInnerDangerOutlinedStyle(context),
                            onPressed: busy
                                ? null
                                : () => onUpdatePlacement(
                                    post.channelKey,
                                    'REMOVED',
                                  ),
                            child: const Text('Mark deleted'),
                          )
                        else
                          OutlinedButton(
                            style: blastInnerDangerOutlinedStyle(context),
                            onPressed: busy
                                ? null
                                : () => onWithdrawSocial(post),
                            child: Text(
                              withdrawingSocialKey == post.channelKey
                                  ? 'Removing...'
                                  : 'Remove old post',
                            ),
                          ),
                      ],
                    ),
                  );
                },
              ),
          ],
        ],
      ),
    );
  }
}

// =============================================================================
// Quick Share Rows + Inline More Formats
// =============================================================================

class QuickShareGroup extends StatelessWidget {
  const QuickShareGroup({
    super.key,
    required this.data,
    required this.activeFlyerKey,
    required this.moreExpanded,
    required this.publicLink,
    required this.unbrandedLink,
    required this.onToggleMore,
    required this.onShareWithAgents,
    required this.onCopyListingLink,
    required this.onCopyUnbrandedLink,
    required this.onSendToLandlord,
    required this.onPrintablePdf,
    required this.onStoryPhotoCard,
    required this.onPartnerAgentLink,
    required this.onConnectedAccounts,
  });

  final PropertyListingWorkspace data;
  final String? activeFlyerKey;
  final bool moreExpanded;
  final String? publicLink;
  final String? unbrandedLink;
  final VoidCallback onToggleMore;
  final VoidCallback onShareWithAgents;
  final VoidCallback onCopyListingLink;
  final VoidCallback onCopyUnbrandedLink;
  final VoidCallback onSendToLandlord;
  final VoidCallback onPrintablePdf;
  final VoidCallback onStoryPhotoCard;
  final VoidCallback onPartnerAgentLink;
  final VoidCallback onConnectedAccounts;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    final activeGrants = data.cobrokeGrants.where((g) => g.isActive).length;
    final connectedCount = data.socialChannels.where((c) => c.enabled).length;
    final busyAnyFlyer = activeFlyerKey != null;

    return Material(
      color: kivilo.surface,
      borderRadius: BorderRadius.circular(20),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _FlatActionRow(
            icon: Icon(Icons.share_outlined, size: 18, color: kivilo.ink),
            title: 'Share with agents',
            subtitle: activeFlyerKey == 'cobroke_card'
                ? 'Preparing...'
                : 'Photo card with co-broke details copied',
            loading: activeFlyerKey == 'cobroke_card',
            onTap: busyAnyFlyer ? null : onShareWithAgents,
          ),
          const Divider(height: 1, indent: 16, endIndent: 16),
          _FlatActionRow(
            icon: Icon(Icons.link_outlined, size: 18, color: kivilo.ink),
            title: 'Copy listing link',
            subtitle: 'Your public listing page with direct enquiry buttons',
            onTap: publicLink != null ? onCopyListingLink : null,
          ),
          const Divider(height: 1, indent: 16, endIndent: 16),
          _FlatActionRow(
            icon: KiviloCopyIcon(size: 18, color: kivilo.ink),
            title: 'Copy unbranded link',
            subtitle:
                'Your registered details stay visible, with no direct enquiry buttons',
            onTap: unbrandedLink != null ? onCopyUnbrandedLink : null,
          ),
          const Divider(height: 1, indent: 16, endIndent: 16),
          _FlatActionRow(
            icon: KiviloWhatsAppIcon(size: 18, color: kivilo.green),
            title: 'Send to landlord',
            subtitle: 'Live listing preview on WhatsApp',
            onTap: onSendToLandlord,
          ),
          const Divider(height: 1, indent: 16, endIndent: 16),
          _FlatActionRow(
            icon: Icon(
              moreExpanded
                  ? Icons.keyboard_arrow_down_rounded
                  : Icons.more_horiz,
              size: 18,
              color: kivilo.ink,
            ),
            title: 'More formats',
            subtitle: 'A4 flyer PDF, Story photo card, partner agent links',
            trailingIcon: moreExpanded
                ? Icons.keyboard_arrow_down_rounded
                : Icons.chevron_right,
            onTap: onToggleMore,
          ),
          AnimatedSize(
            duration: reduceMotion
                ? Duration.zero
                : const Duration(milliseconds: 200),
            curve: Curves.easeOutCubic,
            alignment: Alignment.topCenter,
            child: !moreExpanded
                ? const SizedBox.shrink()
                : Column(
                    children: [
                      const Divider(height: 1, indent: 16, endIndent: 16),
                      _FlatActionRow(
                        icon: Icon(
                          Icons.description_outlined,
                          size: 18,
                          color: kivilo.ink,
                        ),
                        title: 'Printable A4 flyer (PDF)',
                        subtitle: activeFlyerKey == 'pdf'
                            ? 'Preparing...'
                            : 'Print-ready property sheet',
                        loading: activeFlyerKey == 'pdf',
                        onTap: busyAnyFlyer ? null : onPrintablePdf,
                      ),
                      const Divider(height: 1, indent: 16, endIndent: 16),
                      _FlatActionRow(
                        icon: Icon(
                          Icons.photo_outlined,
                          size: 18,
                          color: kivilo.ink,
                        ),
                        title: 'Story photo card (Instagram / Status)',
                        subtitle: activeFlyerKey == 'story'
                            ? 'Preparing...'
                            : 'Vertical 9:16 card with your listing link',
                        loading: activeFlyerKey == 'story',
                        onTap: busyAnyFlyer ? null : onStoryPhotoCard,
                      ),
                      const Divider(height: 1, indent: 16, endIndent: 16),
                      _FlatActionRow(
                        icon: Icon(
                          Icons.handshake_outlined,
                          size: 18,
                          color: kivilo.ink,
                        ),
                        title: activeGrants > 0
                            ? 'Partner agent link ($activeGrants)'
                            : 'Partner agent link',
                        subtitle:
                            "Your partner's contact details appear on their link",
                        onTap: onPartnerAgentLink,
                      ),
                      const Divider(height: 1, indent: 16, endIndent: 16),
                      _FlatActionRow(
                        icon: Icon(
                          Icons.link_outlined,
                          size: 18,
                          color: kivilo.inkSecondary,
                        ),
                        title: 'Connected accounts (Advanced)',
                        subtitle: connectedCount > 0
                            ? '$connectedCount saved'
                            : 'Optional Telegram, Facebook, or Instagram setup',
                        onTap: onConnectedAccounts,
                      ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }
}

/// Secondary row shown on Draft listings so agents can connect Telegram,
/// Facebook, or Instagram accounts before publishing.
class DraftConnectedAccountsRow extends StatelessWidget {
  const DraftConnectedAccountsRow({
    super.key,
    required this.savedCount,
    required this.onTap,
  });

  final int savedCount;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return Material(
      color: kivilo.surface,
      borderRadius: BorderRadius.circular(20),
      clipBehavior: Clip.antiAlias,
      child: _FlatActionRow(
        icon: Icon(Icons.link_outlined, size: 18, color: kivilo.inkSecondary),
        title: 'Connected accounts',
        subtitle: savedCount > 0
            ? '$savedCount saved'
            : 'Optional Telegram, Facebook, or Instagram setup',
        onTap: onTap,
      ),
    );
  }
}

// =============================================================================
// Connected Accounts (Rendered Only When Accounts Connected)
// =============================================================================

class ConnectedAccountsSection extends StatelessWidget {
  const ConnectedAccountsSection({
    super.key,
    required this.channels,
    required this.placements,
    required this.postingSocialId,
    required this.withdrawingSocialKey,
    required this.updatingPlacementKey,
    required this.onReviewAndPost,
    required this.onWithdraw,
    required this.onConfirmRemoved,
    required this.onUpdatePlacement,
    required this.onOpenUrl,
    required this.onManage,
  });

  final List<SocialChannelItem> channels;
  final List<ListingPlacement> placements;
  final String? postingSocialId;
  final String? withdrawingSocialKey;
  final String? updatingPlacementKey;
  final ValueChanged<SocialChannelItem> onReviewAndPost;
  final void Function(SocialChannelItem, ListingPlacement) onWithdraw;
  final ValueChanged<ListingPlacement> onConfirmRemoved;
  final void Function(String channelKey, String status) onUpdatePlacement;
  final ValueChanged<String> onOpenUrl;
  final VoidCallback onManage;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final placementsByKey = <String, ListingPlacement>{
      for (final p in placements) p.channelKey: p,
    };

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(child: Text('Connected accounts', style: text.titleMedium)),
            TextButton(
              style: kiviloTertiaryStyle(context).copyWith(
                minimumSize: const WidgetStatePropertyAll(Size(0, 36)),
                padding: const WidgetStatePropertyAll(
                  EdgeInsets.symmetric(horizontal: 8),
                ),
              ),
              onPressed: onManage,
              child: const Text('Manage'),
            ),
          ],
        ),
        const SizedBox(height: 6),
        Material(
          color: kivilo.surface,
          borderRadius: BorderRadius.circular(20),
          clipBehavior: Clip.antiAlias,
          child: Column(
            children: [
              for (var i = 0; i < channels.length; i++) ...[
                if (i > 0) const Divider(height: 1, indent: 16, endIndent: 16),
                Builder(
                  builder: (context) {
                    final channel = channels[i];
                    final placement =
                        placementsByKey[channel.placementChannelKey];
                    final isInstagram =
                        channel.provider == 'INSTAGRAM_PRO' ||
                        (placement?.channelKey.startsWith('social:instagram') ??
                            false);
                    final isLive = placement != null && placement.isLive;
                    final needsUpdate =
                        placement != null && placement.needsUpdate;
                    final needsRemoval =
                        placement != null && placement.needsRemoval;
                    final postUrl = placement?.externalUrl?.trim();
                    final hasPostUrl = postUrl != null && postUrl.isNotEmpty;

                    return Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 12,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Wrap(
                                  spacing: 8,
                                  runSpacing: 6,
                                  crossAxisAlignment: WrapCrossAlignment.center,
                                  children: [
                                    Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          channel.displayName,
                                          style: text.titleSmall,
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          channel.providerLabel,
                                          style: text.bodySmall,
                                        ),
                                      ],
                                    ),
                                    if (isLive || needsUpdate || needsRemoval)
                                      PortalStatusPill(
                                        status: placement.status,
                                        onSurface: true,
                                      ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          if (isInstagram &&
                              (isLive || needsUpdate || needsRemoval)) ...[
                            const SizedBox(height: 6),
                            Text(
                              'Delete in Instagram first, then mark deleted here.',
                              style: text.bodySmall,
                            ),
                          ],
                          const SizedBox(height: 10),
                          if (isInstagram &&
                              (isLive || needsUpdate || needsRemoval)) ...[
                            KiviloButtonRow(
                              spacing: 8,
                              children: [
                                OutlinedButton.icon(
                                  onPressed: () => onOpenUrl(
                                    hasPostUrl
                                        ? postUrl
                                        : 'https://www.instagram.com/',
                                  ),
                                  icon: const Icon(Icons.open_in_new, size: 16),
                                  label: const Text('Open Instagram'),
                                ),
                                if (needsUpdate)
                                  OutlinedButton(
                                    onPressed: updatingPlacementKey != null
                                        ? null
                                        : () => onUpdatePlacement(
                                            placement.channelKey,
                                            'LIVE',
                                          ),
                                    child: const Text('Mark as updated'),
                                  )
                                else
                                  OutlinedButton.icon(
                                    onPressed: updatingPlacementKey != null
                                        ? null
                                        : () => onUpdatePlacement(
                                            placement.channelKey,
                                            'REMOVED',
                                          ),
                                    icon: const Icon(
                                      Icons.check_circle_outline,
                                      size: 16,
                                    ),
                                    label: const Text('Mark deleted'),
                                  ),
                              ],
                            ),
                            if (needsUpdate) ...[
                              const SizedBox(height: 8),
                              OutlinedButton.icon(
                                style: kiviloDangerOutlinedStyle(context),
                                onPressed: updatingPlacementKey != null
                                    ? null
                                    : () => onUpdatePlacement(
                                        placement.channelKey,
                                        'REMOVED',
                                      ),
                                icon: const Icon(
                                  Icons.check_circle_outline,
                                  size: 16,
                                ),
                                label: const Text('Mark deleted'),
                              ),
                            ],
                          ] else if (needsUpdate) ...[
                            KiviloButtonRow(
                              spacing: 8,
                              children: [
                                if (hasPostUrl)
                                  OutlinedButton.icon(
                                    onPressed: () => onOpenUrl(postUrl),
                                    icon: const Icon(
                                      Icons.open_in_new,
                                      size: 16,
                                    ),
                                    label: const Text('Open post'),
                                  ),
                                OutlinedButton(
                                  onPressed: updatingPlacementKey != null
                                      ? null
                                      : () => onUpdatePlacement(
                                          placement.channelKey,
                                          'LIVE',
                                        ),
                                  child: const Text('Mark as updated'),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            OutlinedButton(
                              style: kiviloDangerOutlinedStyle(context),
                              onPressed: withdrawingSocialKey != null
                                  ? null
                                  : () => onWithdraw(channel, placement),
                              child: Text(
                                withdrawingSocialKey == placement.channelKey
                                    ? 'Removing...'
                                    : 'Remove old post',
                              ),
                            ),
                          ] else if (isLive)
                            KiviloButtonRow(
                              spacing: 8,
                              children: [
                                if (hasPostUrl)
                                  OutlinedButton.icon(
                                    onPressed: () => onOpenUrl(postUrl),
                                    icon: const Icon(
                                      Icons.open_in_new,
                                      size: 16,
                                    ),
                                    label: const Text('Open post'),
                                  ),
                                OutlinedButton(
                                  style: kiviloDangerOutlinedStyle(context),
                                  onPressed: withdrawingSocialKey != null
                                      ? null
                                      : () => onWithdraw(channel, placement),
                                  child: Text(
                                    withdrawingSocialKey == placement.channelKey
                                        ? 'Removing...'
                                        : 'Remove post',
                                  ),
                                ),
                              ],
                            )
                          else if (needsRemoval)
                            KiviloButtonRow(
                              spacing: 8,
                              children: [
                                if (hasPostUrl)
                                  OutlinedButton.icon(
                                    onPressed: () => onOpenUrl(postUrl),
                                    icon: const Icon(
                                      Icons.open_in_new,
                                      size: 16,
                                    ),
                                    label: const Text('Open post'),
                                  ),
                                OutlinedButton.icon(
                                  onPressed: updatingPlacementKey != null
                                      ? null
                                      : () => onConfirmRemoved(placement),
                                  icon: const Icon(
                                    Icons.check_circle_outline,
                                    size: 16,
                                  ),
                                  label: const Text('Confirm removed'),
                                ),
                              ],
                            )
                          else
                            OutlinedButton(
                              onPressed: postingSocialId != null
                                  ? null
                                  : () => onReviewAndPost(channel),
                              child: Text(
                                postingSocialId == channel.id
                                    ? 'Posting...'
                                    : 'Review & post',
                              ),
                            ),
                        ],
                      ),
                    );
                  },
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}

// =============================================================================
// Property Portals (Unlocked Even in Draft)
// =============================================================================

class PortalsSection extends StatelessWidget {
  const PortalsSection({
    super.key,
    required this.portals,
    required this.isDraft,
    required this.onTapPortal,
  });

  final List<ListingPlacement> portals;
  final bool isDraft;
  final ValueChanged<ListingPlacement> onTapPortal;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('Property portals', style: text.titleMedium),
        if (isDraft) ...[
          const SizedBox(height: 2),
          Text(
            'Save photos and copy your description anytime, even before publishing on Kivilo.',
            style: text.bodySmall,
          ),
        ],
        const SizedBox(height: 8),
        Material(
          color: kivilo.surface,
          borderRadius: BorderRadius.circular(20),
          clipBehavior: Clip.antiAlias,
          child: Column(
            children: [
              for (var i = 0; i < portals.length; i++) ...[
                if (i > 0) const Divider(height: 1, indent: 16, endIndent: 16),
                Builder(
                  builder: (context) {
                    final formatted = formatPortalTitle(portals[i]);
                    final compact =
                        MediaQuery.textScalerOf(context).scale(1) >= 1.3;
                    return InkWell(
                      onTap: () => onTapPortal(portals[i]),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(minHeight: 56),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 12,
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      formatted.name,
                                      style: text.titleSmall,
                                    ),
                                    if (formatted.subtitle != null) ...[
                                      const SizedBox(height: 2),
                                      Text(
                                        formatted.subtitle!,
                                        style: text.bodySmall,
                                      ),
                                    ],
                                    if (compact) ...[
                                      const SizedBox(height: 6),
                                      PortalStatusPill(
                                        status: portals[i].status,
                                        onSurface: true,
                                      ),
                                    ],
                                  ],
                                ),
                              ),
                              if (!compact) ...[
                                const SizedBox(width: 8),
                                PortalStatusPill(
                                  status: portals[i].status,
                                  onSurface: true,
                                ),
                              ],
                              const SizedBox(width: 4),
                              Icon(
                                Icons.chevron_right,
                                size: 20,
                                color: kivilo.inkSubtle,
                              ),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}

// =============================================================================
// Activity Section (Compact 1-Row Stats + Enquiries + Owner Update)
// =============================================================================

class ActivitySection extends StatelessWidget {
  const ActivitySection({
    super.key,
    required this.data,
    required this.canSendOwnerStats,
    required this.onSendOwnerStats,
    required this.onReplyWhatsApp,
    required this.onReplyEmail,
    required this.onCallEnquiry,
    required this.onCopyContact,
  });

  final PropertyListingWorkspace data;
  final bool canSendOwnerStats;
  final VoidCallback onSendOwnerStats;
  final ValueChanged<ListingEnquiryItem> onReplyWhatsApp;
  final ValueChanged<ListingEnquiryItem> onReplyEmail;
  final ValueChanged<ListingEnquiryItem> onCallEnquiry;
  final ValueChanged<ListingEnquiryItem> onCopyContact;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final stats = data.analytics;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (data.enquiries.isNotEmpty) ...[
          const KiviloSectionHeading(title: 'Recent enquiries'),
          const SizedBox(height: 10),
          Container(
            decoration: BoxDecoration(
              color: kivilo.surface,
              borderRadius: BorderRadius.circular(20),
            ),
            child: Column(
              children: [
                for (var i = 0; i < data.enquiries.length; i++) ...[
                  if (i > 0) const Divider(height: 1, indent: 16, endIndent: 16),
                  _EnquiryRow(
                    enquiry: data.enquiries[i],
                    onWhatsApp: () => onReplyWhatsApp(data.enquiries[i]),
                    onEmail: () => onReplyEmail(data.enquiries[i]),
                    onCall: () => onCallEnquiry(data.enquiries[i]),
                    onCopy: () => onCopyContact(data.enquiries[i]),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 18),
        ],
        const KiviloSectionHeading(title: 'Activity'),
        const SizedBox(height: 10),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
          decoration: BoxDecoration(
            color: kivilo.surface,
            borderRadius: BorderRadius.circular(20),
          ),
          child: LayoutBuilder(
            builder: (context, constraints) {
              final narrow =
                  constraints.maxWidth < 250 ||
                  MediaQuery.textScalerOf(context).scale(1) >= 1.45;
              final items = [
                _CompactStatColumn(label: 'Views', value: '${stats.totalViews}'),
                _CompactStatColumn(
                  label: 'Enquiries',
                  value: '${stats.enquiriesCount}',
                  highlight: stats.enquiriesCount > 0,
                ),
                _CompactStatColumn(
                  label: 'WhatsApp & calls',
                  value: '${stats.whatsappClicks + stats.callClicks}',
                ),
              ];
              if (narrow) {
                return Wrap(spacing: 16, runSpacing: 12, children: items);
              }
              return IntrinsicHeight(
                child: Row(
                  children: [
                    Expanded(child: items[0]),
                    VerticalDivider(width: 16, color: kivilo.hairline),
                    Expanded(child: items[1]),
                    VerticalDivider(width: 16, color: kivilo.hairline),
                    Expanded(child: items[2]),
                  ],
                ),
              );
            },
          ),
        ),
        if (canSendOwnerStats) ...[
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: onSendOwnerStats,
            icon: const KiviloWhatsAppIcon(size: 16),
            label: const Text('WhatsApp stats to owner'),
          ),
        ],
      ],
    );
  }
}

class _CompactStatColumn extends StatelessWidget {
  const _CompactStatColumn({
    required this.label,
    required this.value,
    this.highlight = false,
  });

  final String label;
  final String value;
  final bool highlight;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          value,
          style: text.titleLarge?.copyWith(
            color: highlight ? kivilo.accent : kivilo.ink,
            fontWeight: FontWeight.w800,
            fontFeatures: const [FontFeature.tabularFigures()],
          ),
        ),
        const SizedBox(height: 2),
        Text(
          label,
          style: text.labelSmall?.copyWith(color: kivilo.inkSecondary),
        ),
      ],
    );
  }
}

class _EnquiryRow extends StatelessWidget {
  const _EnquiryRow({
    required this.enquiry,
    required this.onWhatsApp,
    required this.onEmail,
    required this.onCall,
    required this.onCopy,
  });

  final ListingEnquiryItem enquiry;
  final VoidCallback onWhatsApp;
  final VoidCallback onEmail;
  final VoidCallback onCall;
  final VoidCallback onCopy;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final contact = enquiry.contact.trim();
    final isEmail = contact.contains('@');
    final isPhone = extractCallablePhone(contact) != null;
    final timestamp = formatEnquiryTimestamp(enquiry.createdAt);

    return Padding(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text('${enquiry.name}, $contact', style: text.titleSmall),
              ),
              if (timestamp.isNotEmpty) ...[
                const SizedBox(width: 8),
                Text(
                  timestamp,
                  style: text.labelSmall?.copyWith(
                    color: kivilo.inkSecondary,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
              ],
            ],
          ),
          const SizedBox(height: 2),
          Text(
            [
              'via ${enquiry.sourceLabel}',
              if (enquiry.message != null && enquiry.message!.trim().isNotEmpty)
                enquiry.message!.trim(),
            ].join('\n'),
            style: text.bodySmall,
          ),
          const SizedBox(height: 8),
          if (isPhone)
            KiviloButtonRow(
              spacing: 8,
              children: [
                OutlinedButton.icon(
                  onPressed: onWhatsApp,
                  icon: const KiviloWhatsAppIcon(size: 16),
                  label: const Text('WhatsApp'),
                ),
                OutlinedButton.icon(
                  onPressed: onCall,
                  icon: const Icon(Icons.call_outlined, size: 16),
                  label: const Text('Call'),
                ),
              ],
            )
          else if (isEmail)
            Align(
              alignment: Alignment.centerLeft,
              child: OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(0, 44),
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                ),
                onPressed: onEmail,
                icon: const Icon(Icons.mail_outline, size: 16),
                label: const Text('Reply by email'),
              ),
            )
          else
            Align(
              alignment: Alignment.centerLeft,
              child: OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(0, 44),
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                ),
                onPressed: onCopy,
                icon: const KiviloCopyIcon(size: 16),
                label: const Text('Copy contact'),
              ),
            ),
        ],
      ),
    );
  }
}

class _FlatActionRow extends StatelessWidget {
  const _FlatActionRow({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
    this.loading = false,
    this.trailingIcon = Icons.chevron_right,
  });

  final Widget icon;
  final String title;
  final String subtitle;
  final VoidCallback? onTap;
  final bool loading;
  final IconData trailingIcon;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Opacity(
      opacity: (onTap == null && !loading) ? 0.5 : 1.0,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Row(
              children: [
                SizedBox(
                  width: 28,
                  child: Center(
                    child: loading
                        ? SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: kivilo.accent,
                            ),
                          )
                        : icon,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title, style: text.titleSmall),
                      const SizedBox(height: 2),
                      Text(subtitle, style: text.bodySmall),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Icon(trailingIcon, size: 18, color: kivilo.inkSubtle),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
