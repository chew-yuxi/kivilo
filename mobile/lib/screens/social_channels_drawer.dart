import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../models/listing.dart';
import '../services/api.dart';
import '../services/watermark_exporter.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_theme.dart';
import 'listing_blast_sections.dart';

/// Builds a tracked public URL for social channels (e.g. `?src=telegram`).
String? buildTrackedListingUrl(String? rawUrl, String source) {
  final trimmed = rawUrl?.trim();
  if (trimmed == null || trimmed.isEmpty) return null;
  final uri = Uri.tryParse(trimmed);
  if (uri == null) return trimmed;
  final nextParams = Map<String, String>.from(uri.queryParameters);
  nextParams['src'] = source;
  return uri.replace(queryParameters: nextParams).toString();
}

/// Builds the exact outgoing social caption preview, including mandatory CEA
/// (SG) or BOVAEP (MY) advertiser particulars (with mobile and firm phone) and
/// virtual staging disclosure when any of the first 3 photos is staged.
String buildOutgoingSocialCaption({
  required PropertyListingWorkspace workspace,
  required SocialChannelItem channel,
  required String formattedPrice,
  required String specsSummary,
}) {
  final l = workspace.listing;
  final isMy = workspace.country == 'MY';
  final maxLength = channel.provider == 'TELEGRAM_CHANNEL' ? 1024 : 2200;
  final source = switch (channel.provider) {
    'TELEGRAM_CHANNEL' => 'telegram',
    'FACEBOOK_PAGE' => 'facebook',
    'INSTAGRAM_PRO' => 'instagram',
    _ => 'social',
  };
  final typeTag = l.listingType == 'SALE' ? '[FOR SALE]' : '[FOR RENT]';
  final headline = (l.portalHeadline?.trim().isNotEmpty == true)
      ? l.portalHeadline!.trim()
      : (!l.hideUnitNumber && l.title.trim().isNotEmpty)
      ? l.title.trim()
      : workspace.displayAddress;
  final priceLine = specsSummary.trim().isNotEmpty
      ? '$formattedPrice | ${specsSummary.trim()}'
      : formattedPrice;
  final safeDesc = (l.portalCleanDescription?.trim().isNotEmpty == true)
      ? l.portalCleanDescription!.trim()
      : (!l.hideUnitNumber ? (l.description?.trim() ?? '') : '');
  final trackedUrl = buildTrackedListingUrl(l.publicUrl, source);

  final bodyLines = <String>[
    '$typeTag $headline',
    priceLine,
    workspace.displayAddress,
    if (safeDesc.isNotEmpty) '\n$safeDesc',
    if (trackedUrl != null) '\nFull gallery & viewing: $trackedUrl',
  ];
  final body = bodyLines.join('\n');

  final previewPhotos = workspace.showcasePhotos.isNotEmpty
      ? workspace.showcasePhotos
      : workspace.portalPhotos;
  final hasStagedLeadPhoto = previewPhotos
      .take(3)
      .any((p) => p.isVirtuallyStaged);
  final stagingNote = hasStagedLeadPhoto
      ? 'Note: Photos include virtually staged visuals for illustration.'
      : null;

  final agentName = l.agentName?.trim() ?? '';
  final formattedReg = WatermarkOptions.formatRegistration(
    l.agentCea ?? '',
    country: workspace.country,
  );
  final agencyName = l.agencyName?.trim() ?? '';
  final formattedLicence = WatermarkOptions.formatAgencyLicence(
    l.agencyLicence ?? '',
    country: workspace.country,
  );
  final mobile = l.whatsappNumber?.trim() ?? '';
  final office = l.agencyPhone?.trim() ?? '';
  final distinctPhones =
      mobile.isNotEmpty &&
      office.isNotEmpty &&
      mobile.replaceAll(RegExp(r'\s+'), '') !=
          office.replaceAll(RegExp(r'\s+'), '');

  final agentParts = <String>[
    if (agentName.isNotEmpty) agentName,
    if (formattedReg.isNotEmpty) formattedReg,
    if (distinctPhones) mobile,
  ];
  final agencyParts = <String>[
    if (agencyName.isNotEmpty) agencyName,
    if (formattedLicence.isNotEmpty) formattedLicence,
    if (distinctPhones)
      office
    else if (mobile.isNotEmpty)
      mobile
    else if (isMy && office.isNotEmpty)
      office,
  ];
  final particulars = [
    if (agentParts.isNotEmpty) agentParts.join(', '),
    if (agencyParts.isNotEmpty) agencyParts.join(', '),
  ].join('\n');

  final footer = [
    ?stagingNote,
    if (particulars.isNotEmpty) particulars,
  ].join('\n');

  final combined = footer.isEmpty ? body : '$body\n\n$footer';
  if (combined.length <= maxLength) return combined;

  final separator = footer.isEmpty ? '' : '\n\n';
  final reserved = footer.length + separator.length + 3;
  if (footer.isNotEmpty && maxLength > reserved + 20) {
    final trimmedBody = body.substring(0, maxLength - reserved).trimRight();
    return '$trimmedBody...$separator$footer';
  }
  return '${combined.substring(0, (maxLength - 3).clamp(0, combined.length)).trimRight()}...';
}

/// Opens the KiviloDrawer for connecting or removing social accounts
/// (Telegram Channel, Facebook Page, Instagram Business account).
Future<List<SocialChannelItem>?> showSocialChannelsDrawer({
  required BuildContext context,
  required Api api,
  List<SocialChannelItem> initialChannels = const [],
  ValueChanged<List<SocialChannelItem>>? onChanged,
}) => showKiviloDrawer<List<SocialChannelItem>>(
  context: context,
  builder: (sheetContext) => _SocialChannelsDrawerContent(
    api: api,
    initialChannels: initialChannels,
    onChanged: onChanged,
  ),
);

/// Opens a confirmation preview drawer showing the real 4:5 flyer image and an
/// editable outgoing caption before publishing to a connected social channel.
/// Returns the reviewed caption string when confirmed, or null when cancelled.
Future<String?> showSocialPostPreviewDrawer({
  required BuildContext context,
  required SocialChannelItem channel,
  required PropertyListingWorkspace workspace,
  required String formattedPrice,
  required String specsSummary,
  required Future<Uint8List> Function() loadFlyerBytes,
}) => showKiviloDrawer<String>(
  context: context,
  builder: (_) => _SocialPostPreviewDrawer(
    channel: channel,
    workspace: workspace,
    formattedPrice: formattedPrice,
    specsSummary: specsSummary,
    loadFlyerBytes: loadFlyerBytes,
  ),
);

class _SocialPostPreviewDrawer extends StatefulWidget {
  const _SocialPostPreviewDrawer({
    required this.channel,
    required this.workspace,
    required this.formattedPrice,
    required this.specsSummary,
    required this.loadFlyerBytes,
  });

  final SocialChannelItem channel;
  final PropertyListingWorkspace workspace;
  final String formattedPrice;
  final String specsSummary;
  final Future<Uint8List> Function() loadFlyerBytes;

  @override
  State<_SocialPostPreviewDrawer> createState() =>
      _SocialPostPreviewDrawerState();
}

class _SocialPostPreviewDrawerState extends State<_SocialPostPreviewDrawer> {
  late final Future<Uint8List> _flyerFuture = widget.loadFlyerBytes();
  late final TextEditingController _captionController = TextEditingController(
    text: buildOutgoingSocialCaption(
      workspace: widget.workspace,
      channel: widget.channel,
      formattedPrice: widget.formattedPrice,
      specsSummary: widget.specsSummary,
    ),
  );

  int get _maxLength =>
      widget.channel.provider == 'TELEGRAM_CHANNEL' ? 1024 : 2200;

  @override
  void dispose() {
    _captionController.dispose();
    super.dispose();
  }

  Widget _flyerFallback(
    BuildContext context,
    KiviloPalette kivilo,
    TextTheme text, {
    required String message,
    bool loading = false,
  }) => Container(
    decoration: BoxDecoration(
      color: blastDrawerInnerControlBg(context, kivilo),
      borderRadius: BorderRadius.circular(14),
      border: Border.all(color: kivilo.hairline),
    ),
    padding: const EdgeInsets.all(20),
    alignment: Alignment.center,
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (loading)
          SizedBox(
            width: 24,
            height: 24,
            child: CircularProgressIndicator(
              strokeWidth: 2,
              color: kivilo.accent,
            ),
          )
        else
          Icon(Icons.image_outlined, size: 28, color: kivilo.inkSecondary),
        const SizedBox(height: 10),
        Text(message, textAlign: TextAlign.center, style: text.bodySmall),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final captionText = _captionController.text.trim();
    final charCount = _captionController.text.length;

    return KiviloDrawer(
      title: Text('Review ${widget.channel.providerLabel} post'),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            'Check the photo card, destination, and caption before posting.',
            style: text.bodySmall,
          ),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: blastDrawerCardBg(context, kivilo),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Destination',
                  style: text.labelSmall?.copyWith(color: kivilo.inkSecondary),
                ),
                const SizedBox(height: 2),
                Text(
                  '${widget.channel.displayName} (${widget.channel.providerLabel})',
                  style: text.titleSmall,
                ),
                const SizedBox(height: 12),
                AspectRatio(
                  aspectRatio: 4 / 5,
                  child: FutureBuilder<Uint8List>(
                    future: _flyerFuture,
                    builder: (context, snapshot) {
                      if (snapshot.connectionState == ConnectionState.waiting) {
                        return _flyerFallback(
                          context,
                          kivilo,
                          text,
                          message: 'Loading 4:5 photo card...',
                          loading: true,
                        );
                      }
                      final bytes = snapshot.data;
                      if (snapshot.hasError || bytes == null || bytes.isEmpty) {
                        return _flyerFallback(
                          context,
                          kivilo,
                          text,
                          message:
                              'Preview unavailable right now. Your 4:5 photo card will still be attached when posting.',
                        );
                      }
                      return ClipRRect(
                        borderRadius: BorderRadius.circular(14),
                        child: Image.memory(
                          bytes,
                          fit: BoxFit.cover,
                          errorBuilder: (_, _, _) => _flyerFallback(
                            context,
                            kivilo,
                            text,
                            message:
                                'Preview unavailable right now. Your 4:5 photo card will still be attached when posting.',
                          ),
                        ),
                      );
                    },
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _captionController,
                  minLines: 4,
                  maxLines: 8,
                  maxLength: _maxLength,
                  onChanged: (_) => setState(() {}),
                  style: text.bodyMedium?.copyWith(height: 1.45),
                  decoration: blastInnerInputDecoration(
                    context,
                    labelText: 'Post caption',
                  ).copyWith(counterText: ''),
                ),
                const SizedBox(height: 4),
                Align(
                  alignment: Alignment.centerRight,
                  child: Text(
                    '$charCount / $_maxLength characters',
                    style: text.labelSmall?.copyWith(
                      color: kivilo.inkSecondary,
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 10),
          Text(
            widget.channel.provider == 'INSTAGRAM_PRO'
                ? 'A 4:5 photo card will be posted. Instagram posts must be removed manually in the Instagram app when the property closes.'
                : 'A 4:5 photo card will be posted. You can remove this post from Kivilo when you stop advertising.',
            style: text.labelSmall?.copyWith(color: kivilo.inkSecondary),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: captionText.isEmpty
              ? null
              : () => Navigator.of(context).pop(captionText),
          child: Text('Publish to ${widget.channel.displayName}'),
        ),
      ],
    );
  }
}

class _SocialChannelsDrawerContent extends StatefulWidget {
  const _SocialChannelsDrawerContent({
    required this.api,
    required this.initialChannels,
    this.onChanged,
  });

  final Api api;
  final List<SocialChannelItem> initialChannels;
  final ValueChanged<List<SocialChannelItem>>? onChanged;

  @override
  State<_SocialChannelsDrawerContent> createState() =>
      _SocialChannelsDrawerContentState();
}

class _SocialChannelsDrawerContentState
    extends State<_SocialChannelsDrawerContent> {
  late List<SocialChannelItem> _channels = List<SocialChannelItem>.from(
    widget.initialChannels,
  );
  String _provider = 'TELEGRAM_CHANNEL';
  final _displayName = TextEditingController();
  final _targetId = TextEditingController();
  final _token = TextEditingController();
  bool _obscureToken = true;
  bool _loading = false;
  bool _saving = false;
  bool _changed = false;
  String? _confirmDisconnectId;
  String? _deletingId;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadLatest();
  }

  @override
  void dispose() {
    _displayName.dispose();
    _targetId.dispose();
    _token.dispose();
    super.dispose();
  }

  Future<void> _loadLatest() async {
    setState(() => _loading = true);
    try {
      final list = await widget.api.listSocialChannels();
      if (!mounted) return;
      setState(() => _channels = list);
    } catch (_) {
      // Keep initial list if server is temporarily unavailable.
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String get _targetLabel => switch (_provider) {
    'TELEGRAM_CHANNEL' => 'Channel username or chat ID',
    'FACEBOOK_PAGE' => 'Page ID',
    'INSTAGRAM_PRO' => 'Instagram Business account ID',
    _ => 'Page ID',
  };

  String get _targetHint => switch (_provider) {
    'TELEGRAM_CHANNEL' => '@my_listings_channel',
    'FACEBOOK_PAGE' => '102938475610293',
    'INSTAGRAM_PRO' => '17841400000000000',
    _ => '',
  };

  String get _tokenLabel => switch (_provider) {
    'TELEGRAM_CHANNEL' => 'Telegram Bot token',
    'FACEBOOK_PAGE' => 'Page access token',
    'INSTAGRAM_PRO' => 'Page access token',
    _ => 'Access token',
  };

  String get _setupHelpText => switch (_provider) {
    'TELEGRAM_CHANNEL' =>
      'Add your bot as an administrator in your Telegram channel first, then paste the channel username and bot token.',
    'FACEBOOK_PAGE' =>
      'In Meta Business Suite, generate a Page access token with permission to publish to your Facebook Page, then paste your Page ID and token below.',
    'INSTAGRAM_PRO' =>
      'Link your Instagram Business account to a Facebook Page in Meta Business Suite, then paste the Instagram Business account ID and Page access token below.',
    _ => '',
  };

  Future<void> _connect() async {
    if (_saving) return;
    final name = _displayName.text.trim();
    final target = _targetId.text.trim();
    final token = _token.text.trim();
    if (name.isEmpty) {
      setState(() => _error = 'Enter a display name for this account.');
      return;
    }
    if (target.length < 2) {
      setState(
        () => _error =
            'Enter a valid channel username or Page ID (at least 2 characters).',
      );
      return;
    }
    if (token.length < 8) {
      setState(
        () => _error = 'Enter a valid access token (at least 8 characters).',
      );
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final created = await widget.api.connectSocialChannel(
        provider: _provider,
        displayName: name,
        externalTargetId: target,
        token: token,
      );
      if (!mounted) return;
      _displayName.clear();
      _targetId.clear();
      _token.clear();
      final nextChannels = [
        ..._channels.where((c) => c.id != created.id),
        created,
      ];
      setState(() {
        _channels = nextChannels;
        _changed = true;
      });
      widget.onChanged?.call(nextChannels);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Saved ${created.displayName}. Posting a listing will verify permissions.',
          ),
        ),
      );
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _deleteConfirmed(SocialChannelItem channel) async {
    if (_deletingId != null) return;
    setState(() {
      _deletingId = channel.id;
      _confirmDisconnectId = null;
      _error = null;
    });
    try {
      await widget.api.deleteSocialChannel(channel.id);
      if (!mounted) return;
      final nextChannels = _channels.where((c) => c.id != channel.id).toList();
      setState(() {
        _channels = nextChannels;
        _changed = true;
      });
      widget.onChanged?.call(nextChannels);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _deletingId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return KiviloDrawer(
      title: const Text('Connected accounts'),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            'Optional setup for posting directly to your Telegram channel, Facebook Page, or Instagram Business account. Telegram and Facebook posts can be removed automatically when you stop advertising; Instagram posts require manual removal in the Instagram app.',
            style: text.bodySmall,
          ),
          if (_error != null) ...[
            const SizedBox(height: 10),
            KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
          ],
          if (_channels.isNotEmpty) ...[
            const SizedBox(height: 14),
            Text(
              'Saved accounts (${_channels.length})',
              style: text.titleSmall?.copyWith(
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
            const SizedBox(height: 8),
            Container(
              decoration: BoxDecoration(
                color: blastDrawerCardBg(context, kivilo),
                borderRadius: BorderRadius.circular(16),
              ),
              child: Column(
                children: [
                  for (var i = 0; i < _channels.length; i++) ...[
                    if (i > 0) const Divider(height: 1),
                    Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 10,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Wrap(
                                      spacing: 8,
                                      runSpacing: 4,
                                      crossAxisAlignment:
                                          WrapCrossAlignment.center,
                                      children: [
                                        Text(
                                          _channels[i].displayName,
                                          style: text.titleSmall,
                                        ),
                                        Container(
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 8,
                                            vertical: 2,
                                          ),
                                          decoration: BoxDecoration(
                                            color: blastDrawerInnerControlBg(
                                              context,
                                              kivilo,
                                            ),
                                            borderRadius: BorderRadius.circular(
                                              99,
                                            ),
                                            border: Border.all(
                                              color: kivilo.hairline,
                                            ),
                                          ),
                                          child: Text(
                                            'Saved',
                                            style: text.labelSmall?.copyWith(
                                              color: kivilo.inkSecondary,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      '${_channels[i].providerLabel}, ${_channels[i].externalTargetId}',
                                      style: text.bodySmall,
                                    ),
                                  ],
                                ),
                              ),
                              IconButton(
                                tooltip: 'Disconnect account',
                                onPressed: _deletingId != null
                                    ? null
                                    : () => setState(
                                        () => _confirmDisconnectId =
                                            _confirmDisconnectId ==
                                                _channels[i].id
                                            ? null
                                            : _channels[i].id,
                                      ),
                                icon: Icon(
                                  Icons.delete_outline,
                                  size: 20,
                                  color: kivilo.red,
                                ),
                              ),
                            ],
                          ),
                          if (_confirmDisconnectId == _channels[i].id) ...[
                            const SizedBox(height: 8),
                            Text(
                              'Disconnect ${_channels[i].displayName}? You can reconnect it anytime.',
                              style: text.bodySmall?.copyWith(
                                color: kivilo.ink,
                              ),
                            ),
                            const SizedBox(height: 8),
                            KiviloButtonRow(
                              spacing: 8,
                              children: [
                                TextButton(
                                  style: blastInnerTextButtonStyle(context),
                                  onPressed: _deletingId != null
                                      ? null
                                      : () => setState(
                                          () => _confirmDisconnectId = null,
                                        ),
                                  child: const Text('Cancel'),
                                ),
                                OutlinedButton(
                                  style: blastInnerDangerOutlinedStyle(context),
                                  onPressed: _deletingId != null
                                      ? null
                                      : () => _deleteConfirmed(_channels[i]),
                                  child: const Text('Disconnect'),
                                ),
                              ],
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ] else if (_loading) ...[
            const SizedBox(height: 12),
            Text('Loading saved accounts...', style: text.bodySmall),
          ],
          const SizedBox(height: 16),
          Text('Add an account', style: text.titleSmall),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              for (final (value, label) in const [
                ('TELEGRAM_CHANNEL', 'Telegram'),
                ('FACEBOOK_PAGE', 'Facebook'),
                ('INSTAGRAM_PRO', 'Instagram'),
              ])
                ChoiceChip(
                  label: Text(label),
                  selected: _provider == value,
                  showCheckmark: false,
                  backgroundColor: blastDrawerCardBg(context, kivilo),
                  side: BorderSide(
                    color: _provider == value
                        ? Colors.transparent
                        : kivilo.hairline,
                  ),
                  onSelected: (selected) {
                    if (selected) setState(() => _provider = value);
                  },
                ),
            ],
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _displayName,
            decoration: const InputDecoration(
              labelText: 'Display name',
              hintText: 'District 9 Rentals',
            ),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _targetId,
            decoration: InputDecoration(
              labelText: _targetLabel,
              hintText: _targetHint,
            ),
          ),
          if (_setupHelpText.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              _setupHelpText,
              style: text.labelSmall?.copyWith(color: kivilo.inkSecondary),
            ),
          ],
          const SizedBox(height: 10),
          TextField(
            controller: _token,
            obscureText: _obscureToken,
            decoration: InputDecoration(
              labelText: _tokenLabel,
              suffixIcon: IconButton(
                tooltip: _obscureToken ? 'Show token' : 'Hide token',
                onPressed: () =>
                    setState(() => _obscureToken = !_obscureToken),
                icon: Icon(
                  _obscureToken
                      ? Icons.visibility_outlined
                      : Icons.visibility_off_outlined,
                  size: 18,
                ),
              ),
            ),
          ),
          const SizedBox(height: 8),
          Text(
            'Tokens are encrypted on the server and never shown again.',
            style: text.labelSmall?.copyWith(color: kivilo.inkSecondary),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: _saving
              ? null
              : () => Navigator.of(context).pop(_changed ? _channels : null),
          child: const Text('Done'),
        ),
        FilledButton(
          onPressed: _saving ? null : _connect,
          child: Text(_saving ? 'Saving...' : 'Save account'),
        ),
      ],
    );
  }
}
