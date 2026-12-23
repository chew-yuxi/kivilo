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

/// Optional test hook for downloading portal photo bytes without live HTTP.
@visibleForTesting
Future<Uint8List> Function(String url)? debugPortalPhotoDownloaderOverride;

/// Opens the Family-style height-morphing portal blast tray for a single
/// property portal (PropertyGuru, 99.co, EdgeProp, Mudah, etc.).
Future<List<ListingPlacement>?> showBlastChannelTray({
  required BuildContext context,
  required Api api,
  required PropertyListingWorkspace workspace,
  required ListingPlacement placement,
  ListingChannel? channel,
  ValueChanged<List<ListingPlacement>>? onPlacementsChanged,
}) => showKiviloDrawer<List<ListingPlacement>>(
  context: context,
  builder: (sheetContext) => _BlastChannelTrayContent(
    api: api,
    workspace: workspace,
    placement: placement,
    channel: channel,
    onPlacementsChanged: onPlacementsChanged,
  ),
);

class _BlastChannelTrayContent extends StatefulWidget {
  const _BlastChannelTrayContent({
    required this.api,
    required this.workspace,
    required this.placement,
    this.channel,
    this.onPlacementsChanged,
  });

  final Api api;
  final PropertyListingWorkspace workspace;
  final ListingPlacement placement;
  final ListingChannel? channel;
  final ValueChanged<List<ListingPlacement>>? onPlacementsChanged;

  @override
  State<_BlastChannelTrayContent> createState() =>
      _BlastChannelTrayContentState();
}

class _BlastChannelTrayContentState extends State<_BlastChannelTrayContent> {
  late final TextEditingController _externalUrl = TextEditingController(
    text: widget.placement.externalUrl ?? '',
  );
  late String _currentStatus = widget.placement.status;
  List<ListingPlacement>? _latestPlacements;
  bool _savingAlbum = false;
  int? _savingIndex;
  int? _savedPhotosCount;
  bool _copiedHeadline = false;
  bool _copiedDescription = false;
  bool _openedPortal = false;
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _externalUrl.dispose();
    super.dispose();
  }

  bool get _includesStaged =>
      widget.workspace.portalPhotos.any((p) => p.isVirtuallyStaged);

  String? get _validSavedExternalUrl {
    final trimmed = _externalUrl.text.trim();
    if (trimmed.isEmpty) return null;
    final uri = Uri.tryParse(trimmed);
    if (uri == null ||
        (uri.scheme != 'http' && uri.scheme != 'https') ||
        uri.host.isEmpty) {
      return null;
    }
    return trimmed;
  }

  String get _albumShortName {
    final raw = widget.workspace.displayAddress.trim();
    final firstSegment = raw.split(',').first.trim();
    final clean = firstSegment.isEmpty ? 'Property' : firstSegment;
    return clean.length > 28 ? clean.substring(0, 28).trim() : clean;
  }

  String get _albumName => 'Kivilo - $_albumShortName';

  String get _portalHeadline {
    final server = widget.workspace.listing.portalHeadline?.trim();
    if (server != null && server.isNotEmpty) return server;
    return widget.workspace.displayAddress;
  }

  String get _portalDescription {
    final server = widget.workspace.listing.portalCleanDescription?.trim();
    if (server != null && server.isNotEmpty) return server;
    final channelCopy = widget.channel?.portalCopy?.trim();
    if (channelCopy != null && channelCopy.isNotEmpty) return channelCopy;
    if (!widget.workspace.listing.hideUnitNumber) {
      final desc = widget.workspace.listing.description?.trim();
      if (desc != null && desc.isNotEmpty) return desc;
    }
    return '$_portalHeadline\n${widget.workspace.displayAddress}';
  }

  String? get _portalUrl {
    final channelUrl = widget.channel?.portalUrl?.trim();
    if (channelUrl != null && channelUrl.isNotEmpty) return channelUrl;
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

  String get _openPortalCta {
    final cta = widget.channel?.portalCta?.trim();
    if (cta != null && cta.isNotEmpty) return cta;
    return switch (widget.placement.channelKey) {
      'propertyguru' || 'propertyguru_my' => 'Open AgentNet',
      'iproperty' => 'Open iProperty',
      '99co' => 'Open 99.co',
      'edgeprop' || 'edgeprop_my' => 'Open EdgeProp',
      'mudah' => 'Open Mudah',
      _ => 'Open ${widget.placement.label}',
    };
  }

  Future<Uint8List> _downloadBytes(String url) async {
    final override = debugPortalPhotoDownloaderOverride;
    if (override != null) return override(url);
    final client = Dio(
      BaseOptions(
        connectTimeout: const Duration(seconds: 15),
        receiveTimeout: const Duration(seconds: 30),
      ),
    );
    try {
      final response = await client.get<List<int>>(
        url,
        options: Options(responseType: ResponseType.bytes),
      );
      return Uint8List.fromList(response.data ?? const <int>[]);
    } finally {
      client.close();
    }
  }

  Future<void> _saveAlbumBatch() async {
    if (_savingAlbum) return;
    final photos = widget.workspace.portalPhotos;
    if (photos.isEmpty) return;
    setState(() {
      _savingAlbum = true;
      _savingIndex = 1;
      _error = null;
    });
    try {
      final items = <({Uint8List bytes, String fileName})>[];
      for (var i = 0; i < photos.length; i++) {
        if (mounted) setState(() => _savingIndex = i + 1);
        final photo = photos[i];
        final bytes = await _downloadBytes(photo.url);
        if (bytes.isEmpty) continue;
        final exportBytes = photo.isVirtuallyStaged
            ? await WatermarkExporter.compose(
                bytes,
                const WatermarkOptions(
                  includeBranding: false,
                  isVirtuallyStaged: true,
                ),
              )
            : bytes;
        final safeFileName = photo.fileName.trim().isEmpty
            ? '${(i + 1).toString().padLeft(2, '0')}-${photo.roomLabel.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), '-')}.jpg'
            : photo.fileName.trim();
        items.add((bytes: exportBytes, fileName: safeFileName));
      }
      if (items.isEmpty) {
        if (mounted) {
          setState(
            () => _error =
                'Could not download any photos to save. Check your connection and try again.',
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
              'Could not save photos to your photo library. Check Photos permission and try again.',
        );
        return;
      }
      setState(() => _savedPhotosCount = count);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Saved $count photos to "$_albumName" album.')),
      );
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) {
        setState(() {
          _savingAlbum = false;
          _savingIndex = null;
        });
      }
    }
  }

  Future<void> _copyText(
    String value, {
    required String toast,
    required VoidCallback onCopied,
  }) async {
    await Clipboard.setData(ClipboardData(text: value));
    if (!mounted) return;
    onCopied();
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(toast)));
  }

  Future<void> _openSavedExternalUrl() async {
    final raw = _validSavedExternalUrl;
    if (raw == null) return;
    final uri = Uri.tryParse(raw);
    if (uri == null) return;
    try {
      await openWebUrl(uri, failureMessage: t.couldNotOpenLink);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    }
  }

  Future<void> _openPortal() async {
    final rawUrl = _portalUrl;
    if (rawUrl == null) return;
    final uri = Uri.tryParse(rawUrl);
    if (uri == null) return;
    try {
      await openWebUrl(uri, failureMessage: t.couldNotOpenLink);
      if (mounted) setState(() => _openedPortal = true);
      if (_currentStatus == 'PREPARED') {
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
        } catch (_) {
          // Non-blocking status hint; agent can still mark live below.
        }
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

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final photos = widget.workspace.portalPhotos;
    final placement = widget.placement;
    final isRemoval = placement.needsRemoval;
    final isUpdate = placement.needsUpdate;
    final targetStatus = isRemoval ? 'REMOVED' : 'LIVE';
    final primaryLabel = _submitting
        ? 'Saving...'
        : isRemoval
        ? 'Confirm Removed'
        : isUpdate
        ? 'Confirm Updated'
        : 'Mark Live';

    return KiviloDrawer(
      title: Row(
        children: [
          Expanded(
            child: Text(
              placement.label,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
          ),
          const SizedBox(width: 8),
          _PlacementStatusPill(status: _currentStatus),
        ],
      ),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_error != null) ...[
            KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
            const SizedBox(height: 12),
          ],
          if (!isRemoval) ...[
            _TrayStepCard(
              stepNumber: '1',
              title: _includesStaged ? 'Portal photos' : 'Clean portal photos',
              done: _savedPhotosCount != null && _savedPhotosCount! > 0,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (photos.isEmpty)
                    Text(
                      'No clean original photos are queued yet. You can still copy text and mark live below.',
                      style: text.bodySmall,
                    )
                  else ...[
                    Text(
                      _includesStaged
                          ? 'Saves portal photos in room order (staged photos include the required "Virtually staged" label) to a dedicated album.'
                          : 'Saves clean original photos in room order to a dedicated album for fast portal upload.',
                      style: text.bodySmall,
                    ),
                    const SizedBox(height: 10),
                    if (_savedPhotosCount != null && _savedPhotosCount! > 0)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 12,
                        ),
                        decoration: BoxDecoration(
                          color: kivilo.greenSoft,
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: Row(
                          children: [
                            Icon(
                              Icons.check_circle_outline,
                              size: 18,
                              color: kivilo.green,
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                _includesStaged
                                    ? 'Saved $_savedPhotosCount Portal Photos to "$_albumName"'
                                    : 'Saved $_savedPhotosCount Clean Originals to "$_albumName"',
                                style: text.labelLarge?.copyWith(
                                  color: kivilo.green,
                                  fontFeatures: const [
                                    FontFeature.tabularFigures(),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ),
                      )
                    else
                      OutlinedButton.icon(
                        onPressed: _savingAlbum ? null : _saveAlbumBatch,
                        icon: const Icon(Icons.photo_outlined, size: 18),
                        label: Text(
                          _savingAlbum
                              ? 'Saving ${_savingIndex ?? 1} of ${photos.length}...'
                              : _includesStaged
                              ? 'Save ${photos.length} Portal Photos to "$_albumName" Album'
                              : 'Save ${photos.length} Clean Originals to "$_albumName" Album',
                          style: const TextStyle(
                            fontFeatures: [FontFeature.tabularFigures()],
                          ),
                        ),
                      ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 10),
            _TrayStepCard(
              stepNumber: '2',
              title: 'Copy clean text & open portal',
              done: (_copiedHeadline || _copiedDescription) && _openedPortal,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'Clean copy with no external links or phone numbers so portals do not flag your listing.',
                    style: text.bodySmall,
                  ),
                  const SizedBox(height: 10),
                  KiviloButtonRow(
                    spacing: 8,
                    children: [
                      OutlinedButton.icon(
                        onPressed: () => _copyText(
                          _portalHeadline,
                          toast: 'Copied headline for ${placement.label}',
                          onCopied: () =>
                              setState(() => _copiedHeadline = true),
                        ),
                        icon: _copiedHeadline
                            ? Icon(Icons.check, size: 16, color: kivilo.green)
                            : const KiviloCopyIcon(size: 16),
                        label: const Text(
                          'Copy Headline',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      OutlinedButton.icon(
                        onPressed: () => _copyText(
                          _portalDescription,
                          toast:
                              'Copied clean description for ${placement.label}',
                          onCopied: () =>
                              setState(() => _copiedDescription = true),
                        ),
                        icon: _copiedDescription
                            ? Icon(Icons.check, size: 16, color: kivilo.green)
                            : const KiviloCopyIcon(size: 16),
                        label: const Text(
                          'Copy Clean Description',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                  ),
                  if (_portalUrl != null) ...[
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      onPressed: _openPortal,
                      icon: const Icon(Icons.open_in_new, size: 16),
                      label: Text(_openPortalCta),
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 10),
            _TrayStepCard(
              stepNumber: '3',
              title: isUpdate ? 'Confirm updated on portal' : 'Mark live',
              done: _currentStatus == 'LIVE',
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  TextField(
                    controller: _externalUrl,
                    keyboardType: TextInputType.url,
                    onChanged: (_) => setState(() {}),
                    decoration: const InputDecoration(
                      labelText: 'Live portal link (optional)',
                      hintText: 'https://...',
                    ),
                  ),
                  if (_validSavedExternalUrl != null) ...[
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      onPressed: _openSavedExternalUrl,
                      icon: const Icon(Icons.open_in_new, size: 16),
                      label: const Text('Open saved listing'),
                    ),
                  ],
                ],
              ),
            ),
          ] else ...[
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: kivilo.surfaceRaised,
                borderRadius: BorderRadius.circular(16),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'Remove this listing from ${placement.label} so buyers and tenants do not enquire on a closed unit.',
                    style: text.bodyMedium,
                  ),
                  if (_validSavedExternalUrl != null) ...[
                    const SizedBox(height: 10),
                    OutlinedButton.icon(
                      onPressed: _openSavedExternalUrl,
                      icon: const Icon(Icons.open_in_new, size: 16),
                      label: const Text('Open saved listing'),
                    ),
                  ],
                  if (_portalUrl != null) ...[
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      onPressed: _openPortal,
                      icon: const Icon(Icons.open_in_new, size: 16),
                      label: Text(_openPortalCta),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ],
      ),
      actions: [
        TextButton(
          onPressed: _submitting
              ? null
              : () => Navigator.of(context).pop(_latestPlacements),
          child: const Text('Cancel'),
        ),
        FilledButton(
          style: FilledButton.styleFrom(
            backgroundColor: KiviloColors.actionPink,
            foregroundColor: Colors.white,
          ),
          onPressed: _submitting ? null : () => _submitStatus(targetStatus),
          child: Text(primaryLabel),
        ),
      ],
    );
  }
}

class _TrayStepCard extends StatelessWidget {
  const _TrayStepCard({
    required this.stepNumber,
    required this.title,
    required this.done,
    required this.child,
  });

  final String stepNumber;
  final String title;
  final bool done;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: kivilo.surfaceRaised,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 24,
                height: 24,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: done ? kivilo.greenSoft : kivilo.surface,
                  shape: BoxShape.circle,
                ),
                child: done
                    ? Icon(Icons.check, size: 14, color: kivilo.green)
                    : Text(
                        stepNumber,
                        style: text.labelMedium?.copyWith(
                          color: kivilo.ink,
                          fontWeight: FontWeight.w700,
                          fontFeatures: const [FontFeature.tabularFigures()],
                        ),
                      ),
              ),
              const SizedBox(width: 10),
              Expanded(child: Text(title, style: text.titleSmall)),
            ],
          ),
          const SizedBox(height: 10),
          child,
        ],
      ),
    );
  }
}

class _PlacementStatusPill extends StatelessWidget {
  const _PlacementStatusPill({required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final (label, bg, fg) = switch (status) {
      'LIVE' => ('Live', kivilo.greenSoft, kivilo.green),
      'OPENED' => ('Opened', kivilo.surfaceRaised, kivilo.ink),
      'UPDATE_REQUIRED' => ('Update needed', kivilo.amberSoft, kivilo.amber),
      'REMOVAL_REQUIRED' => ('Remove now', kivilo.redSoft, kivilo.red),
      'REMOVED' => ('Removed', kivilo.surfaceRaised, kivilo.inkSecondary),
      _ => ('Ready', kivilo.surfaceRaised, kivilo.inkSecondary),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(99),
      ),
      child: Text(
        label,
        style: text.labelSmall?.copyWith(
          color: fg,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}
