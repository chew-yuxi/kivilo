import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../l10n/l10n.dart';
import '../models/listing.dart';
import '../services/api.dart';
import '../services/external_url.dart';
import '../services/watermark_exporter.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_icons.dart';
import '../ui/kivilo_theme.dart';
import 'listing_blast_sections.dart';

/// Optional test hook for downloading portal photo bytes without live HTTP.
@visibleForTesting
Future<Uint8List> Function(String url)? debugPortalPhotoDownloaderOverride;

/// Builds a stable album cache key covering album name, photo IDs, and staged
/// inclusion so changing photos or toggling staged photos immediately
/// invalidates the saved-album state across portals.
String buildPortalAlbumSignature(PropertyListingWorkspace workspace) {
  final first = workspace.displayAddress.trim().split(',').first.trim();
  final clean = first.isEmpty ? 'Property' : first;
  final short = clean.length > 28 ? clean.substring(0, 28).trim() : clean;
  final albumName = 'Kivilo - $short';
  final photoIds = workspace.portalPhotos.map((p) => p.id).join(',');
  return '$albumName|$photoIds|${workspace.listing.allowStagedOnPortals}';
}

/// Opens the Family-style height-morphing portal tray for a single portal.
Future<List<ListingPlacement>?> showBlastChannelTray({
  required BuildContext context,
  required Api api,
  required PropertyListingWorkspace workspace,
  required ListingPlacement placement,
  ListingChannel? channel,
  ListingPreflight? preflight,
  VoidCallback? onOpenChecks,
  ValueChanged<List<ListingPlacement>>? onPlacementsChanged,
  String? savedAlbumSignature,
  int? savedAlbumCount,
  void Function(String signature, int count)? onAlbumSaved,
}) => showKiviloDrawer<List<ListingPlacement>>(
  context: context,
  builder: (_) => _BlastChannelTrayContent(
    api: api,
    workspace: workspace,
    placement: placement,
    channel: channel,
    preflight: preflight,
    onOpenChecks: onOpenChecks,
    onPlacementsChanged: onPlacementsChanged,
    savedAlbumSignature: savedAlbumSignature,
    savedAlbumCount: savedAlbumCount,
    onAlbumSaved: onAlbumSaved,
  ),
);

class _BlastChannelTrayContent extends StatefulWidget {
  const _BlastChannelTrayContent({
    required this.api,
    required this.workspace,
    required this.placement,
    this.channel,
    this.preflight,
    this.onOpenChecks,
    this.onPlacementsChanged,
    this.savedAlbumSignature,
    this.savedAlbumCount,
    this.onAlbumSaved,
  });

  final Api api;
  final PropertyListingWorkspace workspace;
  final ListingPlacement placement;
  final ListingChannel? channel;
  final ListingPreflight? preflight;
  final VoidCallback? onOpenChecks;
  final ValueChanged<List<ListingPlacement>>? onPlacementsChanged;
  final String? savedAlbumSignature;
  final int? savedAlbumCount;
  final void Function(String signature, int count)? onAlbumSaved;

  @override
  State<_BlastChannelTrayContent> createState() =>
      _BlastChannelTrayContentState();
}

class _BlastChannelTrayContentState extends State<_BlastChannelTrayContent> {
  late final _externalUrl = TextEditingController(
    text: widget.placement.externalUrl ?? '',
  );
  late String _currentStatus = widget.placement.status;
  late bool _showLinkInput =
      (widget.placement.externalUrl ?? '').trim().isNotEmpty;
  List<ListingPlacement>? _latestPlacements;
  bool _savingAlbum = false;
  bool _openedPortal = false;
  int _completedDownloads = 0;
  int? _savedPhotosCount;
  String? _lastCopiedKind; // 'title' | 'description'
  bool _submitting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    if (widget.savedAlbumCount != null &&
        widget.savedAlbumCount! > 0 &&
        widget.savedAlbumSignature == _albumSignature) {
      _savedPhotosCount = widget.savedAlbumCount;
    }
  }

  @override
  void dispose() {
    _externalUrl.dispose();
    super.dispose();
  }

  ListingPreflight get _preflight =>
      widget.preflight ?? widget.workspace.resolvedPreflight;

  bool get _hasComplianceBlocker =>
      !widget.placement.needsRemoval &&
      (_preflight.hasBlocker ||
          !_preflight.authorityVerified ||
          !_preflight.identityComplete);

  bool get _portalWasOpened =>
      _openedPortal ||
      _currentStatus == 'OPENED' ||
      _currentStatus == 'LIVE' ||
      _currentStatus == 'UPDATE_REQUIRED';

  bool get _includesStaged =>
      widget.workspace.portalPhotos.any((p) => p.isVirtuallyStaged);

  String get _portalLabel => formatPortalTitle(widget.placement).name;

  String get _albumSignature => buildPortalAlbumSignature(widget.workspace);

  String? get _validSavedExternalUrl {
    final trimmed = _externalUrl.text.trim();
    final uri = trimmed.isEmpty ? null : Uri.tryParse(trimmed);
    return (uri != null &&
            (uri.scheme == 'http' || uri.scheme == 'https') &&
            uri.host.isNotEmpty)
        ? trimmed
        : null;
  }

  String get _albumName {
    final first = widget.workspace.displayAddress.trim().split(',').first.trim();
    final clean = first.isEmpty ? 'Property' : first;
    final short = clean.length > 28 ? clean.substring(0, 28).trim() : clean;
    return 'Kivilo - $short';
  }

  String get _portalHeadline {
    final server = widget.workspace.listing.portalHeadline?.trim();
    return (server != null && server.isNotEmpty)
        ? server
        : widget.workspace.displayAddress;
  }

  String get _portalDescription {
    final server = widget.workspace.listing.portalCleanDescription?.trim();
    if (server != null && server.isNotEmpty) return server;
    final copy = widget.channel?.portalCopy?.trim();
    if (copy != null && copy.isNotEmpty) return copy;
    if (!widget.workspace.listing.hideUnitNumber) {
      final desc = widget.workspace.listing.description?.trim();
      if (desc != null && desc.isNotEmpty) return desc;
    }
    return '$_portalHeadline\n${widget.workspace.displayAddress}';
  }

  String? get _portalUrl {
    final url = widget.channel?.portalUrl?.trim();
    if (url != null && url.isNotEmpty) return url;
    return switch (widget.placement.channelKey) {
      'propertyguru' => 'https://agentnet.propertyguru.com.sg/',
      'propertyguru_my' => 'https://agentnet.propertyguru.com.my/',
      'iproperty' => 'https://www.iproperty.com.my/',
      '99co' => 'https://www.99.co/agents',
      'edgeprop' => 'https://www.edgeprop.sg/agent',
      'edgeprop_my' => 'https://www.edgeprop.my/agent',
      'mudah' => 'https://www.mudah.my/',
      _ => null,
    };
  }

  String get _portalDestName {
    final cta = widget.channel?.portalCta?.trim();
    if (cta != null && cta.isNotEmpty) {
      return cta.replaceFirst(RegExp(r'^Open\s+', caseSensitive: false), '');
    }
    return switch (widget.placement.channelKey) {
      'propertyguru' || 'propertyguru_my' => 'AgentNet',
      'iproperty' => 'iProperty',
      '99co' => '99.co',
      'edgeprop' || 'edgeprop_my' => 'EdgeProp',
      'mudah' => 'Mudah',
      _ => _portalLabel,
    };
  }

  String _complianceBlockerSummary() {
    final reasons = <String>[];
    final copyBlocker = _preflight.issues
        .where(
          (i) =>
              i.isBlock &&
              !const {
                'agentName',
                'agentCea',
                'whatsappNumber',
                'agencyName',
                'agencyLicence',
                'agencyPhone',
                'agencyAddress',
                'identity',
                'authority',
                'authorityConfirmedAt',
                'authorityFormCode',
              }.contains(i.field),
        )
        .firstOrNull;
    if (copyBlocker != null) {
      reasons.add(copyBlocker.message);
    } else if (_preflight.hasBlocker &&
        _preflight.authorityVerified &&
        _preflight.identityComplete) {
      reasons.add('Prohibited or blocked wording needs to be fixed.');
    }
    if (!_preflight.authorityVerified) {
      reasons.add("Owner's written permission is not confirmed yet.");
    }
    if (!_preflight.identityComplete) {
      reasons.add(
        widget.workspace.country == 'MY'
            ? 'Complete your REN/REA and firm details before exporting.'
            : 'Complete your CEA and agency details before exporting.',
      );
    }
    return reasons.join(' ');
  }

  Future<Uint8List> _downloadBytes(Dio? client, String url) async {
    final override = debugPortalPhotoDownloaderOverride;
    if (override != null) return override(url);
    final res = await client!.get<List<int>>(
      url,
      options: Options(responseType: ResponseType.bytes),
    );
    return Uint8List.fromList(res.data ?? const <int>[]);
  }

  Future<void> _saveAlbumBatch() async {
    if (_savingAlbum || widget.workspace.portalPhotos.isEmpty) return;
    final photos = widget.workspace.portalPhotos;
    setState(() {
      _savingAlbum = true;
      _completedDownloads = 0;
      _error = null;
    });
    final client = debugPortalPhotoDownloaderOverride == null
        ? Dio(
            BaseOptions(
              connectTimeout: const Duration(seconds: 15),
              receiveTimeout: const Duration(seconds: 30),
            ),
          )
        : null;
    try {
      final downloaded = List<({Uint8List bytes, String fileName})?>.filled(
        photos.length,
        null,
      );
      for (var start = 0; start < photos.length; start += 4) {
        final end = (start + 4).clamp(0, photos.length);
        await Future.wait([
          for (var i = start; i < end; i++)
            () async {
              final photo = photos[i];
              final bytes = await _downloadBytes(client, photo.url);
              if (mounted) setState(() => _completedDownloads++);
              if (bytes.isEmpty) return;
              final out = photo.isVirtuallyStaged
                  ? await WatermarkExporter.compose(
                      bytes,
                      const WatermarkOptions(
                        includeBranding: false,
                        isVirtuallyStaged: true,
                      ),
                    )
                  : bytes;
              final name = photo.fileName.trim().isEmpty
                  ? '${(i + 1).toString().padLeft(2, '0')}-${photo.roomLabel.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), '-')}.jpg'
                  : photo.fileName.trim();
              downloaded[i] = (bytes: out, fileName: name);
            }(),
        ]);
      }
      final items = downloaded
          .whereType<({Uint8List bytes, String fileName})>()
          .toList();
      if (items.isEmpty) {
        if (mounted) {
          setState(
            () => _error =
                'Could not download photos. Check your connection and try again.',
          );
        }
        return;
      }
      final count = await WatermarkExporter.saveOrderedAlbumBatch(
        items,
        albumName: _albumName,
      );
      if (!mounted) return;
      if (count <= 0) {
        setState(
          () => _error =
              'Could not save photos to Photos. Check Photos permission and try again.',
        );
        return;
      }
      setState(() => _savedPhotosCount = count);
      widget.onAlbumSaved?.call(_albumSignature, count);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            count == 1
                ? 'Saved 1 photo to "$_albumName".'
                : 'Saved $count photos to "$_albumName".',
          ),
        ),
      );
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      client?.close();
      if (mounted) setState(() => _savingAlbum = false);
    }
  }

  Future<void> _copyTitle() async {
    if (_hasComplianceBlocker) return;
    await Clipboard.setData(ClipboardData(text: _portalHeadline));
    if (!mounted) return;
    setState(() => _lastCopiedKind = 'title');
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('Title copied for $_portalLabel.')),
    );
  }

  Future<void> _copyDescriptionAndOpenPortal() async {
    if (_hasComplianceBlocker) return;
    await Clipboard.setData(ClipboardData(text: _portalDescription));
    if (!mounted) return;
    setState(() {
      _lastCopiedKind = 'description';
      _error = null;
    });
    final rawUrl = _portalUrl;
    if (rawUrl == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Description copied for $_portalLabel.')),
      );
      return;
    }
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('Description copied. Paste it in $_portalDestName.'),
      ),
    );
    await _openPortalUrl(rawUrl);
  }

  Future<void> _openPortalUrl(String rawUrl, {bool markOpened = true}) async {
    final uri = Uri.tryParse(rawUrl);
    if (uri == null) return;
    try {
      await openWebUrl(uri, failureMessage: t.couldNotOpenLink);
      if (mounted) setState(() => _openedPortal = true);
      if (markOpened &&
          widget.workspace.listing.published &&
          _currentStatus == 'PREPARED') {
        try {
          final res = await widget.api.updateListingPlacement(
            widget.workspace.propertyId,
            channelKey: widget.placement.channelKey,
            status: 'OPENED',
          );
          if (res.placements.isNotEmpty) {
            _latestPlacements = res.placements;
            widget.onPlacementsChanged?.call(res.placements);
          }
          if (mounted) {
            setState(() => _currentStatus = res.placement?.status ?? 'OPENED');
          }
        } catch (_) {}
      }
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    }
  }

  Future<void> _submitStatus(String targetStatus) async {
    if (_submitting) return;
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      final url = _externalUrl.text.trim();
      final result = await widget.api.updateListingPlacement(
        widget.workspace.propertyId,
        channelKey: widget.placement.channelKey,
        status: targetStatus,
        externalUrl: url.isEmpty ? null : url,
        includeExternalUrl: !widget.placement.needsRemoval,
      );
      if (result.placements.isNotEmpty) {
        _latestPlacements = result.placements;
        widget.onPlacementsChanged?.call(result.placements);
      }
      if (!mounted) return;
      Navigator.of(context).pop(result.placements);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Widget _box(
    BuildContext context,
    KiviloPalette kivilo,
    List<Widget> children,
  ) => Container(
    padding: const EdgeInsets.all(14),
    decoration: BoxDecoration(
      color: blastDrawerCardBg(context, kivilo),
      borderRadius: BorderRadius.circular(16),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: children,
    ),
  );

  Widget _photosStep(
    BuildContext context,
    KiviloPalette kivilo,
    TextTheme text,
  ) {
    final photos = widget.workspace.portalPhotos;
    if (_savedPhotosCount != null && _savedPhotosCount! > 0) {
      return Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        decoration: BoxDecoration(
          color: kivilo.greenSoft,
          borderRadius: BorderRadius.circular(14),
        ),
        child: Row(
          children: [
            Icon(Icons.check_circle_outline, size: 18, color: kivilo.green),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                'Photos saved in Photos ($_albumName)',
                style: text.labelLarge?.copyWith(color: kivilo.green),
              ),
            ),
            TextButton(
              style: kiviloTertiaryStyle(context).copyWith(
                minimumSize: const WidgetStatePropertyAll(Size(0, 36)),
                padding: const WidgetStatePropertyAll(
                  EdgeInsets.symmetric(horizontal: 8),
                ),
              ),
              onPressed: _savingAlbum ? null : _saveAlbumBatch,
              child: const Text('Save again'),
            ),
          ],
        ),
      );
    }
    return _box(context, kivilo, [
      Text('1. Save photos', style: text.titleSmall),
      const SizedBox(height: 6),
      if (photos.isEmpty)
        Text(
          'No photos added yet. You can still copy your description and open $_portalDestName below.',
          style: text.bodySmall,
        )
      else ...[
        if (_includesStaged) ...[
          Text(
            'Staged photos include the required Virtually staged label.',
            style: text.bodySmall,
          ),
          const SizedBox(height: 8),
        ],
        OutlinedButton.icon(
          style: blastInnerOutlinedButtonStyle(context),
          onPressed: _savingAlbum ? null : _saveAlbumBatch,
          icon: const Icon(Icons.photo_outlined, size: 18),
          label: Text(
            _savingAlbum
                ? 'Saving ${(_completedDownloads + 1).clamp(1, photos.length)} of ${photos.length}...'
                : 'Save ${photos.length} photo${photos.length == 1 ? '' : 's'} to Photos',
            style: const TextStyle(
              fontFeatures: [FontFeature.tabularFigures()],
            ),
          ),
        ),
      ],
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final dur = MediaQuery.disableAnimationsOf(context)
        ? Duration.zero
        : const Duration(milliseconds: 220);
    final isRemoval = widget.placement.needsRemoval;
    final isUpdate = widget.placement.needsUpdate;
    final isPublished = widget.workspace.listing.published;
    final blocked = _hasComplianceBlocker;
    final portalOpened = _portalWasOpened;
    final isLive = _currentStatus == 'LIVE';

    final step2IsPrimary = !blocked && (!isPublished || !portalOpened);
    final step3IsPrimary = !blocked && isPublished && portalOpened && !isLive;
    final step2Label = _portalUrl != null
        ? 'Copy description & open $_portalDestName'
        : 'Copy description';
    final step3ButtonLabel = _submitting
        ? 'Saving...'
        : isUpdate
        ? 'Mark as updated'
        : isLive
        ? 'Save link'
        : portalOpened
        ? "I've posted it on $_portalLabel"
        : 'Mark as posted';

    return KiviloDrawer(
      title: Row(
        children: [
          Expanded(
            child: Text(
              isRemoval
                  ? 'Remove from $_portalLabel'
                  : isUpdate
                  ? 'Update on $_portalLabel'
                  : 'Post on $_portalLabel',
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
          ),
          const SizedBox(width: 8),
          PortalStatusPill(status: _currentStatus),
        ],
      ),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (!isRemoval)
            Text(
              'Kivilo prepares your photos and description. You publish the listing in $_portalDestName.',
              style: text.bodySmall,
            ),
          if (blocked) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: kivilo.amberSoft,
                borderRadius: BorderRadius.circular(16),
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
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Fix checks before posting to $_portalLabel',
                              style: text.titleSmall?.copyWith(
                                color: kivilo.amber,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              _complianceBlockerSummary(),
                              style: text.bodySmall?.copyWith(
                                color: kivilo.ink,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  if (widget.onOpenChecks != null) ...[
                    const SizedBox(height: 12),
                    FilledButton(
                      onPressed: () {
                        Navigator.of(context).pop(_latestPlacements);
                        widget.onOpenChecks?.call();
                      },
                      child: const Text('Fix before posting'),
                    ),
                  ],
                ],
              ),
            ),
          ],
          if (_error != null) ...[
            const SizedBox(height: 10),
            KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
          ],
          const SizedBox(height: 12),
          if (!isRemoval) ...[
            AnimatedSize(
              duration: dur,
              curve: Curves.easeOutCubic,
              alignment: Alignment.topCenter,
              child: _photosStep(context, kivilo, text),
            ),
            const SizedBox(height: 10),
            _box(context, kivilo, [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      '2. Copy & open $_portalDestName',
                      style: text.titleSmall,
                    ),
                  ),
                  const SizedBox(width: 8),
                  OutlinedButton.icon(
                    style: blastInnerOutlinedButtonStyle(
                      context,
                      minimumSize: const Size(0, 40),
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                    ),
                    onPressed: blocked ? null : _copyTitle,
                    icon: _lastCopiedKind == 'title'
                        ? Icon(Icons.check, size: 15, color: kivilo.green)
                        : const KiviloCopyIcon(size: 15),
                    label: const Text('Copy title'),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 10,
                ),
                decoration: BoxDecoration(
                  color: blastDrawerInnerControlBg(context, kivilo),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: kivilo.hairline),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      _portalHeadline,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: text.labelLarge,
                    ),
                    const SizedBox(height: 2),
                    Text(
                      _portalDescription.replaceAll('\n', ' '),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: text.bodySmall,
                    ),
                  ],
                ),
              ),
              if (_lastCopiedKind != null) ...[
                const SizedBox(height: 6),
                Text(
                  _lastCopiedKind == 'title'
                      ? 'Title copied to clipboard. Paste it in $_portalDestName.'
                      : 'Description copied to clipboard. Paste it in $_portalDestName.',
                  style: text.labelSmall?.copyWith(color: kivilo.green),
                ),
              ],
              const SizedBox(height: 10),
              if (step2IsPrimary)
                FilledButton.icon(
                  onPressed: _copyDescriptionAndOpenPortal,
                  icon: Icon(
                    _portalUrl != null ? Icons.open_in_new : Icons.check,
                    size: 18,
                  ),
                  label: Text(step2Label),
                )
              else
                OutlinedButton.icon(
                  style: blastInnerOutlinedButtonStyle(context),
                  onPressed: blocked ? null : _copyDescriptionAndOpenPortal,
                  icon: Icon(
                    _portalUrl != null ? Icons.open_in_new : Icons.check,
                    size: 18,
                  ),
                  label: Text(step2Label),
                ),
            ]),
            if (!isPublished && !blocked) ...[
              const SizedBox(height: 10),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: Text(
                  'Publish this listing first to track live portal posts.',
                  style: text.bodySmall,
                ),
              ),
            ] else if (isPublished && !blocked) ...[
              const SizedBox(height: 10),
              _box(context, kivilo, [
                Text('3. Track your post', style: text.titleSmall),
                const SizedBox(height: 4),
                if (isLive)
                  Text(
                    'Marked posted by you. Kivilo tracks this status manually and does not sync automatically with $_portalLabel.',
                    style: text.bodySmall,
                  )
                else if (!portalOpened)
                  Text(
                    'Open $_portalDestName and publish your ad there first.',
                    style: text.bodySmall,
                  ),
                const SizedBox(height: 8),
                AnimatedSize(
                  duration: dur,
                  curve: Curves.easeOutCubic,
                  alignment: Alignment.topCenter,
                  child: _showLinkInput
                      ? Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            TextField(
                              controller: _externalUrl,
                              keyboardType: TextInputType.url,
                              onChanged: (_) => setState(() {}),
                              decoration: blastInnerInputDecoration(
                                context,
                                labelText:
                                    'Paste your $_portalLabel listing link',
                                hintText: 'https://...',
                              ),
                            ),
                            if (_validSavedExternalUrl != null) ...[
                              const SizedBox(height: 8),
                              OutlinedButton.icon(
                                style: blastInnerOutlinedButtonStyle(context),
                                onPressed: () => _openPortalUrl(
                                  _validSavedExternalUrl!,
                                  markOpened: false,
                                ),
                                icon: const Icon(Icons.open_in_new, size: 16),
                                label: const Text('Open saved listing'),
                              ),
                            ],
                            const SizedBox(height: 10),
                          ],
                        )
                      : Align(
                          alignment: Alignment.centerLeft,
                          child: TextButton(
                            style: kiviloTertiaryStyle(context).copyWith(
                              minimumSize: const WidgetStatePropertyAll(
                                Size(0, 40),
                              ),
                              padding: const WidgetStatePropertyAll(
                                EdgeInsets.symmetric(horizontal: 4),
                              ),
                            ),
                            onPressed: () =>
                                setState(() => _showLinkInput = true),
                            child: const Text('Add listing link (optional)'),
                          ),
                        ),
                ),
                if (step3IsPrimary)
                  FilledButton(
                    onPressed: _submitting ? null : () => _submitStatus('LIVE'),
                    child: Text(step3ButtonLabel),
                  )
                else
                  OutlinedButton(
                    style: blastInnerOutlinedButtonStyle(context),
                    onPressed: (_submitting || !portalOpened)
                        ? null
                        : () => _submitStatus('LIVE'),
                    child: Text(step3ButtonLabel),
                  ),
              ]),
            ],
          ] else
            _box(context, kivilo, [
              Text(
                'Remove this listing in $_portalDestName so buyers and tenants do not enquire on an unavailable property.',
                style: text.bodyMedium,
              ),
              if (_validSavedExternalUrl != null) ...[
                const SizedBox(height: 10),
                OutlinedButton.icon(
                  style: blastInnerOutlinedButtonStyle(context),
                  onPressed: () => _openPortalUrl(
                    _validSavedExternalUrl!,
                    markOpened: false,
                  ),
                  icon: const Icon(Icons.open_in_new, size: 16),
                  label: const Text('Open saved listing'),
                ),
              ],
              if (_portalUrl != null) ...[
                const SizedBox(height: 8),
                OutlinedButton.icon(
                  style: blastInnerOutlinedButtonStyle(context),
                  onPressed: () => _openPortalUrl(_portalUrl!),
                  icon: const Icon(Icons.open_in_new, size: 16),
                  label: Text('Open $_portalDestName'),
                ),
              ],
            ]),
        ],
      ),
      actions: [
        TextButton(
          onPressed: _submitting
              ? null
              : () => Navigator.of(context).pop(_latestPlacements),
          child: Text(isRemoval ? 'Cancel' : 'Close'),
        ),
        if (isRemoval)
          FilledButton(
            onPressed: _submitting ? null : () => _submitStatus('REMOVED'),
            child: Text(_submitting ? 'Saving...' : 'Confirm removed'),
          ),
      ],
    );
  }
}
