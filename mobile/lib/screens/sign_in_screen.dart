import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config.dart';
import '../l10n/l10n.dart';
import '../services/api_failure.dart';
import '../services/kivilo_auth.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_theme.dart';
import '../ui/kivilo_layout.dart';

/// The emailed six digit code, not a magic link. A link opens the phone's default
/// browser, which for an installed app means the agent ends up signed in somewhere that
/// is not the app. The web client and native app hit the same `/api/auth/otp/*` endpoints.
class SignInScreen extends StatefulWidget {
  const SignInScreen({super.key});

  @override
  State<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends State<SignInScreen> {
  final _email = TextEditingController();
  final _code = TextEditingController();
  final _codeFocus = FocusNode();
  final _password = TextEditingController();
  bool _sent = false;
  bool _resent = false;
  bool _passwordMode = false;
  bool _showPassword = false;
  bool _busy = false;
  int _resendCooldown = 0;
  Timer? _resendTimer;
  String? _error;
  String? _lastAutoVerifiedCode;

  @override
  void dispose() {
    _resendTimer?.cancel();
    _email.dispose();
    _code.dispose();
    _codeFocus.dispose();
    _password.dispose();
    super.dispose();
  }

  void _startResendCooldown() {
    _resendTimer?.cancel();
    setState(() => _resendCooldown = 60);
    _resendTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      if (_resendCooldown <= 1) {
        timer.cancel();
        setState(() => _resendCooldown = 0);
      } else {
        setState(() => _resendCooldown--);
      }
    });
  }

  String _authMessage(KiviloAuthException error) {
    final lower = error.message.toLowerCase();
    final code = (error.code ?? '').toLowerCase();
    if (error.statusCode == 429 ||
        code.contains('rate_limit') ||
        lower.contains('rate limit') ||
        lower.contains('wait a moment') ||
        lower.contains('too many')) {
      return t.signInRateLimited;
    }
    if (code.contains('invalid_code') ||
        code.contains('otp_expired') ||
        lower.contains('expired') ||
        lower.contains('invalid or expired')) {
      return t.signInCodeInvalid;
    }
    if (code.contains('invalid_credentials') ||
        lower.contains('invalid email or password') ||
        lower.contains('invalid login credentials')) {
      return t.signInInvalidCredentials;
    }
    if (code.contains('invalid_email') ||
        lower.contains('invalid email') ||
        lower.contains('valid email')) {
      return t.signInInvalidEmail;
    }
    if (code == 'network') {
      return t.signInConnectFailed;
    }
    return plainError(error);
  }

  Future<void> _openLegal(String path) async {
    final uri = Uri.parse(Config.apiBase).resolve(path);
    try {
      if (!await launchUrl(uri, mode: LaunchMode.externalApplication)) {
        throw ApiFailure(t.couldNotOpenLink, null);
      }
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    }
  }

  Future<void> _run(Future<void> Function() action) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } on KiviloAuthException catch (error) {
      if (!mounted) return;
      setState(() => _error = _authMessage(error));
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _sendCode() {
    final email = _email.text.trim();
    if (email.isEmpty || !email.contains('@')) {
      setState(() => _error = t.signInInvalidEmail);
      return Future.value();
    }
    final wasSent = _sent;
    return _run(() async {
      await KiviloAuth.instance.requestOtp(email);
      if (!mounted) return;
      _code.clear();
      _lastAutoVerifiedCode = null;
      setState(() {
        _sent = true;
        _resent = wasSent;
      });
      _startResendCooldown();
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _codeFocus.requestFocus();
      });
    });
  }

  Future<void> _verify() {
    final code = _code.text.trim();
    if (code.length < 6) {
      setState(() => _error = t.signInCodeInvalid);
      return Future.value();
    }
    return _run(() async {
      await KiviloAuth.instance.verifyOtp(
        email: _email.text.trim(),
        code: code,
      );
    });
  }

  Future<void> _signInWithPassword() => _run(() async {
    await KiviloAuth.instance.signInWithPassword(
      email: _email.text.trim(),
      password: _password.text,
    );
  });

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final title = _passwordMode
        ? t.signInWelcomeBack
        : _sent
        ? t.signInCheckEmail
        : t.signInTagline;
    final subtitle = _passwordMode
        ? t.signInContinue
        : _sent
        ? t.signInEnterCode(_email.text.trim())
        : t.signInIntro;

    return Scaffold(
      backgroundColor: kivilo.canvas,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 28),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Center(child: KiviloMark(size: 68)),
                  const SizedBox(height: 16),
                  Text(
                    'Kivilo',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.titleLarge,
                  ),
                  const SizedBox(height: 48),
                  Text(title, style: Theme.of(context).textTheme.headlineLarge),
                  const SizedBox(height: 8),
                  Text(subtitle, style: Theme.of(context).textTheme.bodyLarge),
                  const SizedBox(height: 32),
                  Text(
                    _sent && !_passwordMode
                        ? t.signInCodeLabel
                        : t.signInEmailLabel,
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 1,
                      color: kivilo.inkSecondary,
                    ),
                  ),
                  const SizedBox(height: 10),
                  if (!_sent || _passwordMode)
                    TextField(
                      controller: _email,
                      enabled: !_busy,
                      autofocus: true,
                      keyboardType: TextInputType.emailAddress,
                      autofillHints: const [AutofillHints.email],
                      decoration: const InputDecoration(
                        hintText: 'you@example.com',
                        prefixIcon: Icon(Icons.mail_outline),
                      ),
                      onChanged: (_) {
                        if (_code.text.isNotEmpty ||
                            _error != null ||
                            _resent ||
                            _lastAutoVerifiedCode != null) {
                          setState(() {
                            _code.clear();
                            _lastAutoVerifiedCode = null;
                            _error = null;
                            _resent = false;
                          });
                        }
                      },
                      onSubmitted: (_) =>
                          _passwordMode ? _signInWithPassword() : _sendCode(),
                    )
                  else
                    _OtpLineInput(
                      controller: _code,
                      focusNode: _codeFocus,
                      enabled: !_busy,
                      hasError: _error != null,
                      semanticsLabel: t.signInCodeLabel,
                      onChanged: (value) {
                        if (value.length < 6) {
                          _lastAutoVerifiedCode = null;
                        }
                        if (_error != null || _resent) {
                          setState(() {
                            _error = null;
                            _resent = false;
                          });
                        }
                        if (value.length == 6 &&
                            !_busy &&
                            value != _lastAutoVerifiedCode) {
                          _lastAutoVerifiedCode = value;
                          unawaited(_verify());
                        }
                      },
                      onSubmitted: (_) => _verify(),
                    ),
                  if (_passwordMode) ...[
                    const SizedBox(height: 20),
                    Text(
                      'PASSWORD',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 1,
                        color: kivilo.inkSecondary,
                      ),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: _password,
                      enabled: !_busy,
                      obscureText: !_showPassword,
                      autofillHints: const [AutofillHints.password],
                      decoration: InputDecoration(
                        hintText: t.signInPasswordHint,
                        prefixIcon: const Icon(Icons.lock_outline),
                        suffixIcon: IconButton(
                          tooltip: _showPassword
                              ? t.signInHidePassword
                              : t.signInShowPassword,
                          icon: Icon(
                            _showPassword
                                ? Icons.visibility_off_outlined
                                : Icons.visibility_outlined,
                          ),
                          onPressed: () =>
                              setState(() => _showPassword = !_showPassword),
                        ),
                      ),
                      onSubmitted: (_) => _signInWithPassword(),
                    ),
                  ],
                  if (_error != null) ...[
                    const SizedBox(height: 16),
                    KiviloNotice(
                      tone: KiviloTone.error,
                      child: Text(
                        _error!,
                        style: TextStyle(color: kivilo.red),
                      ),
                    ),
                  ] else if (_resent && _sent && !_passwordMode) ...[
                    const SizedBox(height: 16),
                    KiviloNotice(
                      tone: KiviloTone.success,
                      child: Text(t.signInCodeResent),
                    ),
                  ],
                  const SizedBox(height: 24),
                  FilledButton(
                    onPressed: _busy
                        ? null
                        : (_passwordMode
                              ? _signInWithPassword
                              : _sent
                              ? _verify
                              : _sendCode),
                    child: Text(
                      _busy
                          ? t.working
                          : _passwordMode
                          ? t.signIn
                          : _sent
                          ? t.signIn
                          : t.signInEmailCode,
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (_sent && !_passwordMode) ...[
                    TextButton(
                      onPressed: _busy || _resendCooldown > 0
                          ? null
                          : _sendCode,
                      child: Text(
                        _resendCooldown > 0
                            ? t.signInResendWait(_resendCooldown)
                            : t.signInResend,
                      ),
                    ),
                    const SizedBox(height: kiviloButtonGap),
                    TextButton(
                      onPressed: _busy
                          ? null
                          : () {
                              _resendTimer?.cancel();
                              setState(() {
                                _sent = false;
                                _resent = false;
                                _resendCooldown = 0;
                                _code.clear();
                                _lastAutoVerifiedCode = null;
                                _error = null;
                              });
                            },
                      child: Text(t.signInDifferentEmail),
                    ),
                  ],
                  if (!_sent || _passwordMode)
                    TextButton(
                      onPressed: _busy
                          ? null
                          : () {
                              _resendTimer?.cancel();
                              setState(() {
                                _passwordMode = !_passwordMode;
                                _sent = false;
                                _resent = false;
                                _resendCooldown = 0;
                                _code.clear();
                                _lastAutoVerifiedCode = null;
                                _error = null;
                              });
                            },
                      child: Text(
                        _passwordMode ? t.signInUseCode : t.signInWithPassword,
                      ),
                    ),
                  const SizedBox(height: 36),
                  const Divider(),
                  const SizedBox(height: 12),
                  Text(
                    t.signInFooter,
                    textAlign: TextAlign.center,
                    style: TextStyle(color: kivilo.inkSecondary, fontSize: 12),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    alignment: WrapAlignment.center,
                    spacing: 8,
                    children: [
                      TextButton(
                        style: kiviloTertiaryStyle(context),
                        onPressed: () => _openLegal('/terms'),
                        child: Text(t.termsOfService),
                      ),
                      TextButton(
                        style: kiviloTertiaryStyle(context),
                        onPressed: () => _openLegal('/privacy'),
                        child: Text(t.settingsPrivacyPolicy),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _OtpLineInput extends StatefulWidget {
  const _OtpLineInput({
    required this.controller,
    required this.focusNode,
    required this.enabled,
    required this.hasError,
    required this.semanticsLabel,
    required this.onChanged,
    required this.onSubmitted,
  });

  final TextEditingController controller;
  final FocusNode focusNode;
  final bool enabled;
  final bool hasError;
  final String semanticsLabel;
  final ValueChanged<String> onChanged;
  final ValueChanged<String> onSubmitted;

  @override
  State<_OtpLineInput> createState() => _OtpLineInputState();
}

class _OtpLineInputState extends State<_OtpLineInput> {
  Timer? _caretTimer;
  bool _caretVisible = true;
  bool _tickersEnabled = true;
  bool _disableAnimations = false;
  int _lastLength = 0;

  @override
  void initState() {
    super.initState();
    _lastLength = widget.controller.text.length;
    widget.controller.addListener(_onInputStateChanged);
    widget.focusNode.addListener(_onInputStateChanged);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _tickersEnabled = TickerMode.valuesOf(context).enabled;
    _disableAnimations = MediaQuery.disableAnimationsOf(context);
    _syncCaretTimer();
  }

  @override
  void didUpdateWidget(covariant _OtpLineInput oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.controller != widget.controller) {
      oldWidget.controller.removeListener(_onInputStateChanged);
      widget.controller.addListener(_onInputStateChanged);
      _lastLength = widget.controller.text.length;
    }
    if (oldWidget.focusNode != widget.focusNode) {
      oldWidget.focusNode.removeListener(_onInputStateChanged);
      widget.focusNode.addListener(_onInputStateChanged);
    }
    _syncCaretTimer();
  }

  @override
  void dispose() {
    _caretTimer?.cancel();
    widget.controller.removeListener(_onInputStateChanged);
    widget.focusNode.removeListener(_onInputStateChanged);
    super.dispose();
  }

  void _onInputStateChanged() {
    final len = widget.controller.text.length;
    if (len != _lastLength) {
      if (len > _lastLength) {
        HapticFeedback.selectionClick();
      }
      _caretTimer?.cancel();
      _caretTimer = null;
      _caretVisible = true;
    }
    _lastLength = len;
    _syncCaretTimer();
    if (mounted) setState(() {});
  }

  void _syncCaretTimer() {
    final shouldShow =
        widget.enabled &&
        widget.focusNode.hasFocus &&
        widget.controller.text.length < 6;
    final shouldBlink =
        shouldShow &&
        _tickersEnabled &&
        !_disableAnimations &&
        !EditableText.debugDeterministicCursor;
    if (!shouldBlink) {
      _caretTimer?.cancel();
      _caretTimer = null;
      _caretVisible = true;
      return;
    }
    if (_caretTimer != null) return;
    _caretVisible = true;
    _caretTimer = Timer.periodic(const Duration(milliseconds: 530), (_) {
      if (!mounted) return;
      setState(() => _caretVisible = !_caretVisible);
    });
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final reducedMotion = _disableAnimations;
    final code = widget.controller.text;
    final hasFocus = widget.focusNode.hasFocus;

    final emptyLineColor = widget.hasError
        ? kivilo.red.withValues(alpha: 0.45)
        : (isDark ? const Color(0xFF3A3A40) : KiviloColors.field);
    final filledLineColor = widget.hasError
        ? kivilo.red
        : (isDark ? const Color(0xFFD4D4D8) : kivilo.ink);
    final activeLineColor = widget.hasError ? kivilo.red : kivilo.accent;

    return Semantics(
      label: widget.semanticsLabel,
      textField: true,
      child: SizedBox(
        height: 58,
        child: Stack(
          alignment: Alignment.center,
          children: [
            ExcludeSemantics(
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final gap = constraints.maxWidth < 300 ? 8.0 : 12.0;
                  return Row(
                    children: [
                      for (var i = 0; i < 6; i++) ...[
                        if (i > 0) SizedBox(width: gap),
                        Expanded(
                          child: _OtpDigitSlot(
                            digit: i < code.length ? code[i] : null,
                            isFilled: i < code.length,
                            isActive:
                                widget.enabled &&
                                hasFocus &&
                                (i == code.length ||
                                    (code.length == 6 && i == 5)),
                            showCaret:
                                widget.enabled &&
                                hasFocus &&
                                i == code.length,
                            caretVisible: _caretVisible,
                            reducedMotion: reducedMotion,
                            digitColor: widget.enabled
                                ? kivilo.ink
                                : kivilo.inkSecondary,
                            caretColor: activeLineColor,
                            lineColor:
                                (widget.enabled &&
                                    hasFocus &&
                                    (i == code.length ||
                                        (code.length == 6 && i == 5)))
                                ? activeLineColor
                                : i < code.length
                                ? filledLineColor
                                : emptyLineColor,
                          ),
                        ),
                      ],
                    ],
                  );
                },
              ),
            ),
            Positioned.fill(
              child: Theme(
                data: Theme.of(context).copyWith(
                  textSelectionTheme: const TextSelectionThemeData(
                    cursorColor: Colors.transparent,
                    selectionColor: Colors.transparent,
                    selectionHandleColor: Colors.transparent,
                  ),
                ),
                child: TextField(
                  controller: widget.controller,
                  focusNode: widget.focusNode,
                  enabled: widget.enabled,
                  autofocus: true,
                  keyboardType: TextInputType.number,
                  textInputAction: TextInputAction.done,
                  textAlign: TextAlign.center,
                  textAlignVertical: TextAlignVertical.center,
                  autofillHints: const [AutofillHints.oneTimeCode],
                  inputFormatters: [
                    FilteringTextInputFormatter.digitsOnly,
                    LengthLimitingTextInputFormatter(6),
                  ],
                  showCursor: false,
                  cursorColor: Colors.transparent,
                  enableInteractiveSelection: true,
                  style: const TextStyle(
                    color: Colors.transparent,
                    fontSize: 28,
                    height: 1.4,
                  ),
                  decoration: const InputDecoration(
                    filled: false,
                    fillColor: Colors.transparent,
                    isDense: true,
                    contentPadding: EdgeInsets.symmetric(vertical: 10),
                    counterText: '',
                    border: InputBorder.none,
                    enabledBorder: InputBorder.none,
                    focusedBorder: InputBorder.none,
                    disabledBorder: InputBorder.none,
                    errorBorder: InputBorder.none,
                    focusedErrorBorder: InputBorder.none,
                  ),
                  onTap: () {
                    final end = widget.controller.text.length;
                    widget.controller.selection = TextSelection.collapsed(
                      offset: end,
                    );
                  },
                  onChanged: widget.onChanged,
                  onSubmitted: widget.onSubmitted,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _OtpDigitSlot extends StatelessWidget {
  const _OtpDigitSlot({
    required this.digit,
    required this.isFilled,
    required this.isActive,
    required this.showCaret,
    required this.caretVisible,
    required this.reducedMotion,
    required this.digitColor,
    required this.caretColor,
    required this.lineColor,
  });

  final String? digit;
  final bool isFilled;
  final bool isActive;
  final bool showCaret;
  final bool caretVisible;
  final bool reducedMotion;
  final Color digitColor;
  final Color caretColor;
  final Color lineColor;

  @override
  Widget build(BuildContext context) {
    final lineHeight = isActive ? 2.5 : (isFilled ? 2.0 : 1.5);
    return Column(
      mainAxisAlignment: MainAxisAlignment.end,
      children: [
        Expanded(
          child: Center(
            child: digit != null
                ? Text(
                    digit!,
                    style: TextStyle(
                      fontSize: 28,
                      fontWeight: FontWeight.w600,
                      height: 1.0,
                      color: digitColor,
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
                  )
                : showCaret
                ? AnimatedOpacity(
                    opacity: caretVisible ? 1.0 : 0.0,
                    duration: reducedMotion
                        ? Duration.zero
                        : const Duration(milliseconds: 140),
                    child: Container(
                      width: 2,
                      height: 26,
                      decoration: BoxDecoration(
                        color: caretColor,
                        borderRadius: BorderRadius.circular(1),
                      ),
                    ),
                  )
                : const SizedBox.shrink(),
          ),
        ),
        const SizedBox(height: 8),
        SizedBox(
          height: 3,
          child: Align(
            alignment: Alignment.bottomCenter,
            child: AnimatedContainer(
              duration: reducedMotion
                  ? Duration.zero
                  : const Duration(milliseconds: 140),
              curve: Curves.easeOut,
              height: lineHeight,
              decoration: BoxDecoration(
                color: lineColor,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
          ),
        ),
      ],
    );
  }
}
