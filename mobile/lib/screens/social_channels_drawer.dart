import 'package:flutter/material.dart';

import '../models/listing.dart';
import '../services/api.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_theme.dart';

/// Opens the borderless KiviloDrawer for connecting or removing official social
/// auto-post channels (Telegram Channel, Facebook Page, Instagram Pro).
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
    'FACEBOOK_PAGE' => 'Facebook Page ID',
    'INSTAGRAM_PRO' => 'Instagram Business Account ID',
    _ => 'Channel ID',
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
    'INSTAGRAM_PRO' => 'Meta Graph access token',
    _ => 'Access token',
  };

  Future<void> _connect() async {
    if (_saving) return;
    final name = _displayName.text.trim();
    final target = _targetId.text.trim();
    final token = _token.text.trim();
    if (name.isEmpty) {
      setState(() => _error = 'Enter a display name for this channel.');
      return;
    }
    if (target.length < 2) {
      setState(
        () => _error =
            'Enter a valid target ID or username (at least 2 characters).',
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
        SnackBar(content: Text('Connected ${created.displayName}.')),
      );
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _confirmAndDelete(SocialChannelItem channel) async {
    if (_deletingId != null) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Disconnect channel?'),
        content: Text(
          'Disconnect ${channel.displayName} (${channel.providerLabel})? You can reconnect it anytime.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: kiviloDangerFilled,
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Disconnect'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() {
      _deletingId = channel.id;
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
      title: const Text('Official social channels'),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            'Connect your own Telegram channel, Facebook Page, or Instagram Business account for 1-tap posting and automatic takedown when a unit closes.',
            style: text.bodySmall,
          ),
          if (_error != null) ...[
            const SizedBox(height: 10),
            KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
          ],
          if (_channels.isNotEmpty) ...[
            const SizedBox(height: 14),
            Text(
              'Connected channels (${_channels.length})',
              style: text.titleSmall?.copyWith(
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
            const SizedBox(height: 8),
            Container(
              decoration: BoxDecoration(
                color: kivilo.surfaceRaised,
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
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  _channels[i].displayName,
                                  style: text.titleSmall,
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
                            tooltip: 'Disconnect channel',
                            onPressed: _deletingId == _channels[i].id
                                ? null
                                : () => _confirmAndDelete(_channels[i]),
                            icon: Icon(
                              Icons.delete_outline,
                              size: 20,
                              color: kivilo.red,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ] else if (_loading) ...[
            const SizedBox(height: 12),
            Text('Loading connected channels...', style: text.bodySmall),
          ],
          const SizedBox(height: 16),
          Text('Add a channel', style: text.titleSmall),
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
          if (_provider == 'TELEGRAM_CHANNEL') ...[
            const SizedBox(height: 6),
            Text(
              'Add your bot as channel admin first.',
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
          style: FilledButton.styleFrom(
            backgroundColor: KiviloColors.actionPink,
            foregroundColor: Colors.white,
          ),
          onPressed: _saving ? null : _connect,
          child: Text(_saving ? 'Connecting...' : 'Connect channel'),
        ),
      ],
    );
  }
}
