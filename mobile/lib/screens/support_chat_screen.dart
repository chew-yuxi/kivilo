import 'dart:async';

import 'package:flutter/material.dart';

import '../models/support.dart';
import '../services/api.dart';
import '../services/capture_queue.dart' show newCaptureId;
import '../services/product_events.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_icons.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_theme.dart';
import 'guides_screen.dart';

class SupportChatScreen extends StatefulWidget {
  const SupportChatScreen({
    super.key,
    this.api,
    this.source = 'home_footer',
    this.enablePolling = true,
  });

  final Api? api;
  final String source;
  final bool enablePolling;

  @override
  State<SupportChatScreen> createState() => _SupportChatScreenState();
}

class _SupportChatScreenState extends State<SupportChatScreen> {
  static const List<String> _starterPrompts = [
    'How does virtual staging work?',
    'Photos stuck uploading',
    'Report a bug or request a feature',
  ];

  late final _api = widget.api ?? Api();
  final _composer = TextEditingController();
  final _scroll = ScrollController();

  Loading<SupportOverview>? _loadReq;
  StreamSubscription<SupportOverview>? _loadSub;
  SupportOverview? _overview;
  String? _loadError;
  bool _loading = true;
  bool _sending = false;
  bool _awaitingReply = false;
  Timer? _pollTimer;
  int _pollTicks = 0;
  int _mutationSeq = 0;
  bool _pollingInFlight = false;

  @override
  void initState() {
    super.initState();
    ProductEvents.current?.record(ProductScreenName.support);
    ProductEvents.current?.recordAction('support_opened', {
      'source': widget.source,
    });
    _load(savedFirst: true);
  }

  @override
  void dispose() {
    _loadSub?.cancel();
    _pollTimer?.cancel();
    _composer.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _load({bool savedFirst = false}) async {
    await _loadSub?.cancel();
    if (!mounted) return;
    final req = _api.load(
      _api.supportOverview,
      savedFirst: savedFirst,
      retainKey: 'support',
    );
    _loadReq = req;
    final cached = req.latest;
    setState(() {
      if (cached != null) _overview = cached;
      _loading = _overview == null;
      _loadError = null;
    });
    if (cached != null) _scrollToBottom();
    _loadSub = req.stream.listen(
      (data) {
        if (!mounted || !identical(_loadReq, req)) return;
        final hadData = _overview != null;
        setState(() {
          _overview = data;
          _loadError = null;
          _loading = false;
        });
        if (!hadData) _scrollToBottom();
      },
      onError: (Object error) {
        if (!mounted || !identical(_loadReq, req)) return;
        final msg = plainError(error);
        if (_overview == null) {
          setState(() {
            _loadError = msg;
            _loading = false;
          });
        } else {
          setState(() => _loading = false);
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(msg)),
          );
        }
      },
    );
    try {
      await req.fresh;
    } catch (_) {
      // Handled by _loadSub.onError while keeping RefreshIndicator safe.
    } finally {
      if (mounted && identical(_loadReq, req) && _loading) {
        setState(() => _loading = false);
      }
    }
  }

  void _startPolling() {
    if (!widget.enablePolling) return;
    _pollTimer?.cancel();
    _pollTicks = 0;
    _pollTimer = Timer.periodic(const Duration(milliseconds: 2500), (_) async {
      _pollTicks += 1;
      if (_pollTicks > 14) {
        _pollTimer?.cancel();
        if (mounted) setState(() => _awaitingReply = false);
        return;
      }
      if (_pollingInFlight || _sending) return;
      _pollingInFlight = true;
      final seq = _mutationSeq;
      try {
        final next = await _api.supportOverview();
        if (!mounted || _sending || seq != _mutationSeq) return;
        final lastAuthor = next.activeCase?.messages.lastOrNull?.author;
        final resolved = lastAuthor != null && lastAuthor != 'CUSTOMER';
        setState(() {
          _overview = next;
          if (resolved) _awaitingReply = false;
        });
        if (resolved) {
          _pollTimer?.cancel();
          _scrollToBottom();
        }
      } catch (_) {
        // Silent background poll preserves current conversation state.
      } finally {
        _pollingInFlight = false;
      }
    });
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_scroll.hasClients) return;
      final maxExtent = _scroll.position.maxScrollExtent;
      if (MediaQuery.disableAnimationsOf(context)) {
        _scroll.jumpTo(maxExtent);
        return;
      }
      _scroll.animateTo(
        maxExtent,
        duration: const Duration(milliseconds: 220),
        curve: Curves.easeOutCubic,
      );
    });
  }

  Future<void> _send([String? preset]) async {
    final text = (preset ?? _composer.text).trim();
    if (text.isEmpty || _sending) return;
    _mutationSeq += 1;
    _pollTimer?.cancel();
    _pollTimer = null;
    final previousOverview = _overview;
    final previousDraft = preset == null ? _composer.text : null;
    final currentCase = _overview?.activeCase;
    final hadCase = currentCase != null;
    if (preset == null) _composer.clear();

    final optimistic = SupportChatMessage(
      id: 'local:${DateTime.now().millisecondsSinceEpoch}',
      author: 'CUSTOMER',
      body: text,
      createdAt: DateTime.now(),
    );

    setState(() {
      _sending = true;
      _overview = SupportOverview(
        assistantEnabled: _overview?.assistantEnabled ?? true,
        assistantName: _overview?.assistantName ?? 'Kivilo AI',
        activeCase: SupportCaseDetail(
          id: currentCase?.id ?? 'pending',
          subject: currentCase?.subject ?? text,
          status: 'OPEN',
          handedOff: currentCase?.handedOff ?? false,
          createdAt: currentCase?.createdAt ?? DateTime.now(),
          updatedAt: DateTime.now(),
          messages: [...?currentCase?.messages, optimistic],
        ),
        cases: _overview?.cases ?? const [],
      );
    });
    _scrollToBottom();

    ProductEvents.current?.recordAction('support_message_sent', {
      'caseState': hadCase ? 'reply' : 'new',
    });

    try {
      final updated = await _api.sendSupportMessage(
        body: text,
        caseId: currentCase?.id,
        clientId: newCaptureId(),
        source: 'mobile',
        locale: Localizations.maybeLocaleOf(context)?.toLanguageTag(),
      );
      if (!mounted) return;
      final lastMsg = updated.activeCase?.messages.lastOrNull;
      final stillCustomerLast = lastMsg?.author == 'CUSTOMER';
      setState(() {
        _overview = updated;
        _sending = false;
        _awaitingReply =
            stillCustomerLast &&
            updated.assistantEnabled &&
            updated.activeCase?.handedOff != true;
      });
      _scrollToBottom();
      if (_awaitingReply) _startPolling();
    } catch (error) {
      if (!mounted) return;
      if (previousDraft != null && _composer.text.isEmpty) {
        _composer.text = previousDraft;
      }
      setState(() {
        _sending = false;
        _overview = previousOverview;
      });
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(plainError(error))));
    }
  }

  void _openGuides() {
    Navigator.of(context).push<void>(
      MaterialPageRoute(builder: (_) => GuidesScreen(api: _api)),
    );
  }

  static String _supportStatusLabel(String raw) => switch (raw.toUpperCase()) {
    'OPEN' => 'Open',
    'HANDED_OFF' => 'With Kivilo team',
    'CLOSED' || 'RESOLVED' => 'Closed',
    _ => raw.toLowerCase().replaceAll('_', ' '),
  };

  void _showEarlierChats() {
    final cases = _overview?.cases ?? const <SupportCaseSummary>[];
    showKiviloDrawer<void>(
      context: context,
      builder: (_) => SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Earlier chats',
                style: Theme.of(context).textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 12),
              for (final item in cases) ...[
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(
                    item.subject,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  subtitle: Text(
                    '${_supportStatusLabel(item.status)}, ${item.messageCount} ${item.messageCount == 1 ? 'message' : 'messages'}',
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final activeCase = _overview?.activeCase;
    final messages = activeCase?.messages ?? const <SupportChatMessage>[];
    final assistantName = _overview?.assistantName ?? 'Kivilo AI';

    return Scaffold(
      backgroundColor: kivilo.canvas,
      appBar: AppBar(
        titleSpacing: 0,
        title: Row(
          children: [
            const KiviloOpenDoorMark(size: 26),
            const SizedBox(width: 10),
            Flexible(
              child: Text(
                'Kivilo Support',
                overflow: TextOverflow.ellipsis,
                style: Theme.of(context).appBarTheme.titleTextStyle,
              ),
            ),
            const SizedBox(width: 6),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
              decoration: BoxDecoration(
                color: kivilo.surfaceRaised,
                borderRadius: BorderRadius.circular(99),
              ),
              child: Text(
                'AI',
                style: text.labelSmall?.copyWith(
                  color: kivilo.inkSecondary,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ],
        ),
        actions: [
          if ((_overview?.cases.length ?? 0) > 1)
            IconButton(
              tooltip: 'Earlier chats',
              onPressed: _showEarlierChats,
              icon: const Icon(Icons.history),
            ),
          IconButton(
            tooltip: 'View guides',
            onPressed: _openGuides,
            icon: const Icon(Icons.help_outline),
          ),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: _loading && _overview == null
                ? const KiviloListSkeleton(rows: 4)
                : _loadError != null && _overview == null
                ? KiviloMessage(
                    icon: Icons.cloud_off_outlined,
                    title: 'Could not load Support',
                    body: _loadError!,
                    actionLabel: 'Try again',
                    onAction: () => _load(savedFirst: false),
                  )
                : RefreshIndicator(
                    onRefresh: () => _load(savedFirst: false),
                    child: ListView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      controller: _scroll,
                      padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
                    children: [
                      if (messages.isEmpty) ...[
                        _AgentBubble(
                          sender: assistantName,
                          chip: 'AI',
                          body:
                              'Hi, I am $assistantName from Kivilo Support. Ask me how any feature works, or tell me what went wrong and our team will step in here.',
                        ),
                        const SizedBox(height: 14),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            for (final prompt in _starterPrompts)
                              ActionChip(
                                label: Text(prompt),
                                backgroundColor: kivilo.surface,
                                side: BorderSide(color: kivilo.hairline),
                                onPressed: () => _send(prompt),
                              ),
                          ],
                        ),
                      ] else ...[
                        for (final msg in messages) ...[
                          if (msg.isCustomer)
                            _UserBubble(body: msg.body)
                          else
                            _AgentBubble(
                              sender: msg.isStaff ? 'Kivilo team' : assistantName,
                              chip: msg.isStaff ? 'Staff' : 'AI',
                              body: msg.body,
                            ),
                          const SizedBox(height: 10),
                        ],
                        if (activeCase?.handedOff == true)
                          Padding(
                            padding: const EdgeInsets.symmetric(vertical: 8),
                            child: Center(
                              child: Text(
                                'A person from the Kivilo team will reply here.',
                                style: text.bodySmall?.copyWith(
                                  color: kivilo.inkSubtle,
                                  fontWeight: FontWeight.w500,
                                ),
                              ),
                            ),
                          ),
                      ],
                      if (_awaitingReply)
                        _AgentBubble(
                          sender: assistantName,
                          chip: 'AI',
                          body: 'Checking Kivilo guides...',
                        ),
                    ],
                  ),
                ),
          ),
          SafeArea(
            top: false,
            child: Container(
              padding: const EdgeInsets.fromLTRB(14, 10, 14, 12),
              decoration: BoxDecoration(
                color: kivilo.surface,
                border: Border(top: BorderSide(color: kivilo.hairline)),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Expanded(
                    child: TextField(
                      controller: _composer,
                      minLines: 1,
                      maxLines: 4,
                      textInputAction: TextInputAction.send,
                      onSubmitted: (_) => _send(),
                      decoration: InputDecoration(
                        hintText: 'Message Kivilo Support...',
                        filled: true,
                        fillColor: kivilo.surfaceRaised,
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 11,
                        ),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(24),
                          borderSide: BorderSide.none,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Semantics(
                    button: true,
                    label: 'Send message',
                    child: InkWell(
                      onTap: _sending ? null : () => _send(),
                      borderRadius: BorderRadius.circular(99),
                      child: Container(
                        width: 44,
                        height: 44,
                        decoration: BoxDecoration(
                          color: _sending ? kivilo.surfaceRaised : kivilo.ctaBg,
                          shape: BoxShape.circle,
                        ),
                        child: Center(
                          child: CustomPaint(
                            size: const Size(18, 18),
                            painter: _SendArrowPainter(
                              color: _sending ? kivilo.inkSubtle : kivilo.ctaFg,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _UserBubble extends StatelessWidget {
  const _UserBubble({required this.body});

  final String body;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return Align(
      alignment: Alignment.centerRight,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 310),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(
            color: kivilo.ctaBg,
            borderRadius: BorderRadius.circular(18),
          ),
          child: Text(
            body,
            style: Theme.of(
              context,
            ).textTheme.bodyMedium?.copyWith(color: kivilo.ctaFg, height: 1.4),
          ),
        ),
      ),
    );
  }
}

class _AgentBubble extends StatelessWidget {
  const _AgentBubble({
    required this.sender,
    required this.chip,
    required this.body,
  });

  final String sender;
  final String chip;
  final String body;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Align(
      alignment: Alignment.centerLeft,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 320),
        child: Container(
          padding: const EdgeInsets.fromLTRB(14, 10, 14, 12),
          decoration: BoxDecoration(
            color: kivilo.surface,
            borderRadius: BorderRadius.circular(18),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    sender,
                    style: text.labelMedium?.copyWith(
                      color: kivilo.inkSecondary,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(width: 6),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 6,
                      vertical: 1.5,
                    ),
                    decoration: BoxDecoration(
                      color: kivilo.surfaceRaised,
                      borderRadius: BorderRadius.circular(99),
                    ),
                    child: Text(
                      chip,
                      style: text.labelSmall?.copyWith(
                        color: kivilo.inkSecondary,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 5),
              Text(
                body,
                style: text.bodyMedium?.copyWith(
                  color: kivilo.ink,
                  height: 1.4,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SendArrowPainter extends CustomPainter {
  const _SendArrowPainter({required this.color});

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final p = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.2
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    final cx = size.width * 0.5;
    canvas.drawLine(Offset(cx, size.height * 0.8), Offset(cx, size.height * 0.2), p);
    canvas.drawPath(
      Path()
        ..moveTo(size.width * 0.25, size.height * 0.45)
        ..lineTo(cx, size.height * 0.2)
        ..lineTo(size.width * 0.75, size.height * 0.45),
      p,
    );
  }

  @override
  bool shouldRepaint(_SendArrowPainter oldDelegate) => oldDelegate.color != color;
}
