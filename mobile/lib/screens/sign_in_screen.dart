import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config.dart';
import '../l10n/l10n.dart';
import '../services/api_failure.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_theme.dart';
import '../ui/kivilo_layout.dart';

/// The emailed six digit code, not a magic link. A link opens the phone's default
/// browser, which for an installed app means the agent ends up signed in somewhere that
/// is not the app. The web client does exactly this, and the same Send Email Hook
/// delivers for both, so there is nothing server-side to add for this screen.
class SignInScreen extends StatefulWidget {
  const SignInScreen({super.key});

  @override
  State<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends State<SignInScreen> {
  final _email = TextEditingController();
  final _code = TextEditingController();
  final _password = TextEditingController();
  bool _sent = false;
  bool _resent = false;
  bool _passwordMode = false;
  bool _showPassword = false;
  bool _busy = false;
  int _resendCooldown = 0;
  Timer? _resendTimer;
  String? _error;

  @override
  void dispose() {
    _resendTimer?.cancel();
    _email.dispose();
    _code.dispose();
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

  String _authMessage(AuthException error) {
    final lower = error.message.toLowerCase();
    final code = (error.code ?? '').toLowerCase();
    if (code.contains('rate_limit') ||
        lower.contains('rate limit') ||
        lower.contains('only request this after') ||
        lower.contains('too many requests')) {
      return t.signInRateLimited;
    }
    if (code.contains('otp_expired') ||
        lower.contains('expired') ||
        lower.contains('otp') ||
        lower.contains('token')) {
      return t.signInCodeInvalid;
    }
    if (code.contains('invalid_credentials') ||
        lower.contains('invalid login credentials')) {
      return t.signInInvalidCredentials;
    }
    if (lower.contains('unable to validate email') ||
        lower.contains('invalid email') ||
        lower.contains('valid email')) {
      return t.signInInvalidEmail;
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
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } on AuthRetryableFetchException {
      if (!mounted) return;
      setState(() => _error = t.signInConnectFailed);
    } on AuthException catch (error) {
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
      await Supabase.instance.client.auth.signInWithOtp(email: email);
      if (!mounted) return;
      setState(() {
        _sent = true;
        _resent = wasSent;
      });
      _startResendCooldown();
    });
  }

  Future<void> _verify() => _run(() async {
    await Supabase.instance.client.auth.verifyOTP(
      email: _email.text.trim(),
      token: _code.text.trim(),
      type: OtpType.email,
    );
  });

  Future<void> _signInWithPassword() => _run(() async {
    await Supabase.instance.client.auth.signInWithPassword(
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
                            _resent) {
                          setState(() {
                            _code.clear();
                            _error = null;
                            _resent = false;
                          });
                        }
                      },
                      onSubmitted: (_) =>
                          _passwordMode ? _signInWithPassword() : _sendCode(),
                    )
                  else
                    TextField(
                      controller: _code,
                      autofocus: true,
                      keyboardType: TextInputType.number,
                      maxLength: 6,
                      inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                      decoration: const InputDecoration(
                        hintText: '000000',
                        prefixIcon: Icon(Icons.lock_outline),
                        counterText: '',
                      ),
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
