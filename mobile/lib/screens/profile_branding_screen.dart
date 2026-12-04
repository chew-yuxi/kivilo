import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:path_provider/path_provider.dart';

import '../l10n/l10n.dart';
import '../models/agency.dart';
import '../models/maintenance.dart';
import '../services/api.dart';
import '../services/capture_backend.dart';
import '../services/workspace.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_theme.dart';
import 'branding_drawer.dart';

/// Full-screen editor for the agent's personal identity, country/register,
/// contact phone, personal report header branding, and managed team headers.
class ProfileBrandingScreen extends StatefulWidget {
  const ProfileBrandingScreen({
    super.key,
    this.api,
    this.workspace,
    this.initialProfile,
    this.initialBranding,
    this.picker,
  });

  final Api? api;
  final Workspace? workspace;
  final UserProfile? initialProfile;
  final AgentBranding? initialBranding;
  final ImagePicker? picker;

  @override
  State<ProfileBrandingScreen> createState() => _ProfileBrandingScreenState();
}

class _ProfileBrandingScreenState extends State<ProfileBrandingScreen> {
  late final Api _api = widget.api ?? Api();
  late final Loading<UserProfile> _profileLoading = _api.load(
    _api.me,
    retainKey: 'me',
  );
  late final Loading<AgentBranding?> _brandingLoading = _api.load(
    _api.branding,
    retainKey: 'branding',
  );
  late final Loading<AgencyIndex> _teamsLoading = _api.load(
    _api.agencies,
    retainKey: 'agencies',
  );

  late final TextEditingController _name = TextEditingController(
    text:
        widget.initialProfile?.name ??
        widget.workspace?.profile?.name ??
        _profileLoading.latest?.name ??
        '',
  );
  late final TextEditingController _phone = TextEditingController(
    text:
        widget.initialProfile?.phone ??
        widget.workspace?.profile?.phone ??
        _profileLoading.latest?.phone ??
        widget.initialBranding?.phone ??
        _brandingLoading.latest?.phone ??
        '',
  );
  late final TextEditingController _agencyName = TextEditingController(
    text:
        widget.initialBranding?.agencyName ??
        _brandingLoading.latest?.agencyName ??
        '',
  );
  late final TextEditingController _licence = TextEditingController(
    text:
        widget.initialBranding?.agencyLicence ??
        _brandingLoading.latest?.agencyLicence ??
        '',
  );
  late final TextEditingController _cea = TextEditingController(
    text:
        widget.initialBranding?.ceaRegistration ??
        _brandingLoading.latest?.ceaRegistration ??
        '',
  );

  String _country = 'SG';
  String? _email;
  String? _existingLogoUrl;
  Uint8List? _newLogo;
  bool _removeLogo = false;
  bool _saving = false;
  bool _nameEdited = false;
  bool _phoneEdited = false;
  bool _countryEdited = false;
  bool _brandingEdited = false;
  bool _hadBranding = false;
  String? _error;

  StreamSubscription<UserProfile>? _profileSub;
  StreamSubscription<AgentBranding?>? _brandingSub;

  @override
  void initState() {
    super.initState();
    final seededProfile =
        widget.initialProfile ??
        widget.workspace?.profile ??
        _profileLoading.latest;
    final seededBranding = widget.initialBranding ?? _brandingLoading.latest;
    if (seededProfile != null) _applyProfile(seededProfile);
    if (seededBranding != null) _applyBranding(seededBranding);

    _profileSub = _profileLoading.stream.listen(
      (profile) {
        if (!mounted) return;
        setState(() => _applyProfile(profile));
      },
      onError: (_) {},
    );
    _brandingSub = _brandingLoading.stream.listen(
      (branding) {
        if (!mounted) return;
        setState(() => _applyBranding(branding));
      },
      onError: (_) {},
    );
  }

  void _applyProfile(UserProfile profile) {
    if (!_nameEdited && _name.text != profile.name) {
      _name.text = profile.name;
    }
    if (!_countryEdited) {
      _country = profile.country ?? 'SG';
    }
    if (!_phoneEdited && profile.phone != null && _phone.text.isEmpty) {
      _phone.text = profile.phone!;
    }
    _email = profile.email ?? _email;
  }

  void _applyBranding(AgentBranding? branding) {
    if (branding == null) return;
    _hadBranding = true;
    _existingLogoUrl ??= branding.logoUrl;
    if (!_brandingEdited) {
      _agencyName.text = branding.agencyName;
      _licence.text = branding.agencyLicence ?? '';
      _cea.text = branding.ceaRegistration ?? '';
    }
    if (!_phoneEdited && _phone.text.isEmpty && branding.phone != null) {
      _phone.text = branding.phone!;
    }
  }

  @override
  void dispose() {
    _profileSub?.cancel();
    _brandingSub?.cancel();
    _name.dispose();
    _phone.dispose();
    _agencyName.dispose();
    _licence.dispose();
    _cea.dispose();
    super.dispose();
  }

  Future<void> _pickLogo() async {
    if (_saving) return;
    final root = await getApplicationSupportDirectory();
    if (await File('${root.path}/$supportingDocumentPickerFilename').exists()) {
      if (mounted) {
        setState(
          () => _error =
              'Reopen Supporting documents to recover the previous photo before choosing a logo.',
        );
      }
      return;
    }
    final picked = await (widget.picker ?? ImagePicker()).pickImage(
      source: ImageSource.gallery,
      maxWidth: 800,
      maxHeight: 800,
      imageQuality: 90,
    );
    if (picked == null) return;
    final bytes = await picked.readAsBytes();
    if (!mounted) return;
    setState(() {
      _newLogo = bytes;
      _removeLogo = false;
      _brandingEdited = true;
      _error = null;
    });
  }

  Future<void> _pickCountry() => showKiviloSelectSheet<String>(
    context: context,
    title: t.whereYouWork,
    value: _country,
    options: [
      KiviloSelectOption(
        value: 'SG',
        label: countryName('SG'),
        description: 'CEA registration & SGD',
      ),
      KiviloSelectOption(
        value: 'MY',
        label: countryName('MY'),
        description: 'REN registration & MYR',
      ),
    ],
    onSelected: (chosen) => setState(() {
      _country = chosen;
      _countryEdited = true;
    }),
  );

  Future<void> _openTeamBranding(AgencySummary team) async {
    if (_saving) return;
    setState(() => _error = null);
    try {
      final detail = await _api.agency(team.id);
      if (!mounted) return;
      final saved = await showKiviloDrawer<AgentBranding>(
        context: context,
        builder: (_) => BrandingDrawer(
          api: _api,
          current: detail.branding,
          teamId: team.id,
          teamName: team.name,
          country: _country,
        ),
      );
      if (saved != null && mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('${team.name} branding saved')));
      }
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    }
  }

  Future<void> _save() async {
    final cleanName = _name.text.trim();
    if (cleanName.isEmpty) {
      setState(() => _error = 'Enter your name before saving.');
      return;
    }
    final cleanAgency = _agencyName.text.trim();
    final wantsBranding =
        cleanAgency.isNotEmpty ||
        _newLogo != null ||
        _removeLogo ||
        _licence.text.trim().isNotEmpty ||
        _cea.text.trim().isNotEmpty ||
        _hadBranding;
    if (wantsBranding && cleanAgency.isEmpty) {
      setState(
        () => _error = 'Enter an agency name to save report branding and logo.',
      );
      return;
    }

    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final cleanPhone = _phone.text.trim();
      final savedProfile = await _api.updateProfile(
        name: cleanName,
        phone: cleanPhone,
        country: _country,
      );

      if (cleanAgency.isNotEmpty) {
        var savedBranding = await _api.saveBranding({
          'agentName': cleanName,
          'agencyName': cleanAgency,
          'agencyLicence': _licence.text.trim(),
          'ceaRegistration': _cea.text.trim(),
          'phone': cleanPhone,
        });
        if (_newLogo != null) {
          savedBranding = await _api.uploadBrandingLogo(_newLogo!);
        } else if (_removeLogo) {
          savedBranding = await _api.removeBrandingLogo();
        }
        if (savedBranding != null) {
          _api.retainView('branding', savedBranding);
        }
      }

      widget.workspace?.profile = savedProfile;
      HapticFeedback.lightImpact();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Profile and branding saved')),
      );
      Navigator.of(context).pop(savedProfile);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final text = Theme.of(context).textTheme;
    final logoUrl = _removeLogo ? null : _existingLogoUrl;
    final Widget? logoPreview = _newLogo != null
        ? Image.memory(_newLogo!, fit: BoxFit.contain)
        : logoUrl != null
        ? Image.network(
            logoUrl,
            fit: BoxFit.contain,
            errorBuilder: (_, _, _) =>
                Icon(Icons.store_rounded, color: kivilo.inkSubtle),
          )
        : null;

    final displayName = _name.text.trim().isEmpty
        ? t.settingsYourAccount
        : _name.text.trim();
    final agencyTitle = _agencyName.text.trim().isEmpty
        ? 'Personal report header'
        : _agencyName.text.trim();
    final regText = _cea.text.trim();
    final licenceText = _licence.text.trim();
    final phoneText = _phone.text.trim();
    final credentialLine = [
      displayName,
      if (regText.isNotEmpty) '${registrationName(_country)} $regText',
      if (licenceText.isNotEmpty) 'Licence $licenceText',
    ].join(', ');

    final previewBg = dark ? kivilo.surface : KiviloColors.ink;
    final previewInk = Colors.white;
    final previewMuted = Colors.white.withValues(alpha: 0.72);
    final previewAccent = KiviloColors.darkRose;

    return Scaffold(
      backgroundColor: dark ? kivilo.canvas : kivilo.surface,
      appBar: AppBar(
        backgroundColor: dark ? kivilo.canvas : kivilo.surface,
        title: const Text('Profile & branding'),
      ),
      bottomNavigationBar: Material(
        color: dark ? kivilo.canvas : kivilo.surfaceRaised,
        elevation: 0,
        child: DecoratedBox(
          decoration: BoxDecoration(
            border: Border(
              top: BorderSide(color: kivilo.hairline, width: 0.5),
            ),
          ),
          child: KiviloActionFooter(
            child: FilledButton(
              onPressed: _saving ? null : _save,
              child: Text(_saving ? 'Saving...' : 'Save changes'),
            ),
          ),
        ),
      ),
      body: SafeArea(
        bottom: false,
        child: KiviloContent(
          maxWidth: 720,
          child: StreamBuilder<UserProfile>(
            initialData: _profileLoading.latest ?? widget.initialProfile,
            stream: _profileLoading.stream,
            builder: (context, profileSnapshot) {
              if (!profileSnapshot.hasData &&
                  !profileSnapshot.hasError &&
                  _name.text.isEmpty) {
                return const KiviloListSkeleton(rows: 4);
              }
              return ListView(
                padding: kiviloScreenPadding,
                children: [
                  // Live identity card mirroring reports, watermarks, and listings.
                  Container(
                    padding: const EdgeInsets.all(18),
                    decoration: BoxDecoration(
                      color: previewBg,
                      borderRadius: BorderRadius.circular(18),
                      border: dark ? Border.all(color: kivilo.hairline) : null,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'REPORT, WATERMARK & LISTING IDENTITY',
                          style: text.labelSmall?.copyWith(
                            color: previewAccent,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 0.7,
                          ),
                        ),
                        const SizedBox(height: 14),
                        Row(
                          children: [
                            Container(
                              width: 52,
                              height: 52,
                              padding: const EdgeInsets.all(5),
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.08),
                                borderRadius: BorderRadius.circular(14),
                              ),
                              alignment: Alignment.center,
                              child:
                                  logoPreview ??
                                  Text(
                                    KiviloMonogramAvatar.initialsFor(
                                      displayName,
                                    ),
                                    style: TextStyle(
                                      color: previewAccent,
                                      fontSize: 18,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                            ),
                            const SizedBox(width: 14),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    agencyTitle,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: text.titleMedium?.copyWith(
                                      color: previewInk,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    credentialLine,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: text.bodySmall?.copyWith(
                                      color: previewMuted,
                                    ),
                                  ),
                                  if (phoneText.isNotEmpty) ...[
                                    const SizedBox(height: 2),
                                    Text(
                                      phoneText,
                                      style: text.bodySmall?.copyWith(
                                        color: previewAccent,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: kiviloSectionGap),
                  const KiviloSectionHeading(title: 'Your profile'),
                  const SizedBox(height: kiviloHeadingGap),
                  Card(
                    color: dark ? kivilo.surface : kivilo.surfaceRaised,
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          TextField(
                            controller: _name,
                            textCapitalization: TextCapitalization.words,
                            decoration: InputDecoration(labelText: t.yourName),
                            onChanged: (_) => setState(() => _nameEdited = true),
                          ),
                          const SizedBox(height: 12),
                          TextField(
                            controller: _phone,
                            keyboardType: TextInputType.phone,
                            decoration: const InputDecoration(
                              labelText: 'Phone / WhatsApp',
                              hintText: 'e.g. +65 9123 4567',
                            ),
                            onChanged: (_) =>
                                setState(() => _phoneEdited = true),
                          ),
                          const SizedBox(height: 8),
                          const Divider(height: 1),
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: Icon(
                              Icons.flag_outlined,
                              color: kivilo.accent,
                            ),
                            title: Text(t.whereYouWork),
                            subtitle: Text(
                              '${countryName(_country)} (${registrationName(_country)})',
                            ),
                            trailing: Icon(
                              Icons.chevron_right,
                              color: kivilo.inkSubtle,
                            ),
                            onTap: _saving ? null : _pickCountry,
                          ),
                          if (_email != null && _email!.isNotEmpty) ...[
                            const Divider(height: 1),
                            ListTile(
                              contentPadding: EdgeInsets.zero,
                              leading: Icon(
                                Icons.mail_outline,
                                color: kivilo.inkSecondary,
                              ),
                              title: const Text('Sign-in email'),
                              subtitle: Text(_email!),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: kiviloSectionGap),
                  KiviloSectionHeading(
                    title: t.personalReportBranding,
                    subtitle: t.usedForPropertiesOutsideYourTeams,
                  ),
                  const SizedBox(height: kiviloHeadingGap),
                  Card(
                    color: dark ? kivilo.surface : kivilo.surfaceRaised,
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Row(
                            children: [
                              Container(
                                width: 64,
                                height: 64,
                                padding: const EdgeInsets.all(6),
                                decoration: BoxDecoration(
                                  color: dark
                                      ? kivilo.surfaceRaised
                                      : kivilo.surface,
                                  borderRadius: BorderRadius.circular(14),
                                  border: Border.all(color: kivilo.hairline),
                                ),
                                child:
                                    logoPreview ??
                                    Icon(
                                      Icons.store_rounded,
                                      color: kivilo.inkSubtle,
                                    ),
                              ),
                              const SizedBox(width: 14),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(t.logo, style: text.titleMedium),
                                    Text(t.logoDetail, style: text.bodySmall),
                                  ],
                                ),
                              ),
                              TextButton(
                                onPressed: _saving ? null : _pickLogo,
                                child: Text(
                                  logoPreview == null ? t.choose : t.replace,
                                ),
                              ),
                              if (logoPreview != null)
                                IconButton(
                                  tooltip: t.removeLogo,
                                  onPressed: _saving
                                      ? null
                                      : () => setState(() {
                                          _newLogo = null;
                                          _removeLogo = true;
                                          _brandingEdited = true;
                                        }),
                                  icon: const Icon(Icons.close_rounded),
                                ),
                            ],
                          ),
                          const SizedBox(height: 16),
                          TextField(
                            controller: _agencyName,
                            textCapitalization: TextCapitalization.words,
                            decoration: InputDecoration(
                              labelText: t.agencyName,
                              helperText:
                                  'Required to save report branding and photo watermarks.',
                            ),
                            onChanged: (_) =>
                                setState(() => _brandingEdited = true),
                          ),
                          const SizedBox(height: 12),
                          TextField(
                            controller: _licence,
                            textCapitalization: TextCapitalization.characters,
                            decoration: InputDecoration(
                              labelText: t.agencyLicenceOptional,
                              hintText: 'e.g. L3010000A',
                            ),
                            onChanged: (_) =>
                                setState(() => _brandingEdited = true),
                          ),
                          const SizedBox(height: 12),
                          TextField(
                            controller: _cea,
                            textCapitalization: TextCapitalization.characters,
                            decoration: InputDecoration(
                              labelText:
                                  'Your ${registrationName(_country)} registration (optional)',
                              hintText: _country == 'MY'
                                  ? 'e.g. 12345'
                                  : 'e.g. R061234B',
                            ),
                            onChanged: (_) =>
                                setState(() => _brandingEdited = true),
                          ),
                        ],
                      ),
                    ),
                  ),
                  StreamBuilder<AgencyIndex>(
                    initialData: _teamsLoading.latest,
                    stream: _teamsLoading.stream,
                    builder: (context, teamSnapshot) {
                      final managed = (teamSnapshot.data?.agencies ?? const [])
                          .where((team) => team.role != 'AGENT')
                          .toList();
                      if (managed.isEmpty) return const SizedBox.shrink();
                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const SizedBox(height: kiviloSectionGap),
                          const KiviloSectionHeading(
                            title: 'Team report headers',
                            subtitle:
                                'Edit your team header, licence, and contact details.',
                          ),
                          const SizedBox(height: kiviloHeadingGap),
                          Card(
                            color: dark ? kivilo.surface : kivilo.surfaceRaised,
                            clipBehavior: Clip.antiAlias,
                            child: Column(
                              children: [
                                for (var i = 0; i < managed.length; i++) ...[
                                  if (i > 0) const Divider(height: 1),
                                  ListTile(
                                    leading: Icon(
                                      Icons.person_outline,
                                      color: kivilo.ink,
                                    ),
                                    title: Text(managed[i].name),
                                    subtitle: const Text(
                                      'Tap to edit team header & logo',
                                    ),
                                    trailing: Icon(
                                      Icons.chevron_right,
                                      color: kivilo.inkSubtle,
                                    ),
                                    onTap: () => _openTeamBranding(managed[i]),
                                  ),
                                ],
                              ],
                            ),
                          ),
                        ],
                      );
                    },
                  ),
                  if (_error != null) ...[
                    const SizedBox(height: 16),
                    KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
                  ],
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}
