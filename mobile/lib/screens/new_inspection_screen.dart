import 'dart:async';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../l10n/l10n.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/capture_queue.dart';
import '../services/play_billing.dart';
import '../services/read_cache.dart';
import '../services/store_billing.dart';
import '../models/agency.dart';
import '../models/agreement_extract.dart';
import '../models/property_work.dart';
import 'billing_screen.dart';
import 'contact_picker_screen.dart';
import 'property_picker_screen.dart';
import '../services/product_events.dart';
import '../ui/tenancy_period.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';
import '../ui/walkthrough_rooms.dart';

class NewInspectionScreen extends StatefulWidget {
  const NewInspectionScreen({
    super.key,
    this.api,
    this.initialAgency,
    this.initialProperty,
    this.initialBedrooms,
    this.initialBathrooms,
    this.cache,
    this.offerVerification = false,
    this.freeChecksLeft,
    this.country = 'SG',
    this.billing,
    this.initialAgreement,
    this.initialAgreementFiles,
  });

  /// Where the agent works, which a new property is made in. Fixed once it is made.
  final String country;

  /// Free client checks left, to say what verifying both parties uses; null on Pro.
  final int? freeChecksLeft;
  final AgencySummary? initialAgency;

  /// Pre-selected existing/pre-lease property, skipping address re-entry.
  final StartableProperty? initialProperty;
  final int? initialBedrooms;
  final int? initialBathrooms;

  /// Offers to start CEA due diligence on both parties with the check-in.
  final bool offerVerification;
  final Api? api;
  final ReadCache? cache;
  final StoreBilling? billing;
  final AgreementExtractResult? initialAgreement;
  final List<XFile>? initialAgreementFiles;

  @override
  State<NewInspectionScreen> createState() => _NewInspectionScreenState();
}

class _NewInspectionScreenState extends State<NewInspectionScreen> {
  final _form = GlobalKey<FormState>();
  final _errorKey = GlobalKey();
  bool _verifyParties = true;
  String _representedRole = 'LANDLORD';
  bool _counterpartyUnrepresented = true;
  late final _api = widget.api ?? Api();
  late final ReadCache _cache = widget.cache ?? ReadCache();
  late AgencySummary? _agency = widget.initialAgency;

  /// An existing property keeps its own country; a new one is in the agent's.
  String get _propertyCountry => _existing?.country ?? widget.country;
  String get _currency => currencyFor(_propertyCountry);
  bool get _malaysia => _propertyCountry == 'MY';

  /// CEA due diligence is Singapore law, so it is never offered in Malaysia.
  bool get _offersVerification => widget.offerVerification && !_malaysia;

  /// Sent with the create, so a retry after a lost response returns the same check-in.
  String _clientId = newCaptureId();

  WalkthroughProfile _profile = WalkthroughProfile.condo;
  String? _guessedReason;
  bool _hdbPrefilled = false;
  int _bedrooms = 2;
  int _bathrooms = 2;
  final Set<String> _levels = <String>{};
  late final Map<String, bool> _spaces = Map<String, bool>.of(
    defaultsForProfile(WalkthroughProfile.condo).spaces,
  );
  final _custom = <String>[];

  String get _propertyType => _profile.propertyType;

  void _applyProfile(
    WalkthroughProfile profile, {
    int? suggestedBedrooms,
    int? suggestedBathrooms,
    String? guessedReason,
    bool hdbPrefilled = false,
  }) {
    final defaults = defaultsForProfile(
      profile,
      suggestedBedrooms: suggestedBedrooms,
      suggestedBathrooms: suggestedBathrooms,
    );
    _profile = profile;
    _guessedReason = guessedReason;
    _hdbPrefilled = hdbPrefilled;
    _bedrooms = defaults.bedrooms;
    _bathrooms = defaults.bathrooms;
    _levels
      ..clear()
      ..addAll(defaults.levels);
    _spaces
      ..clear()
      ..addAll(defaults.spaces);
  }

  /// A property this account already manages, when the check-in is for a new tenancy
  /// there. Its address and workspace are its own.
  late bool _choosingExisting = widget.initialProperty != null;
  late StartableProperty? _existing = widget.initialProperty;

  /// The last check-in's room names at [_existing], offered and removable one by one.
  final _previousRooms = <String>[];
  bool _usePreviousRooms = true;

  /// With an existing property: its last landlord is this tenancy's too, linked as
  /// that same person by the server.
  late bool _sameLandlord =
      widget.initialProperty == null ||
      widget.initialProperty!.lastLandlordName != null;

  /// With an existing property that has a completed check-out: copy its rooms,
  /// inventory and reviewed photos into this new check-in ("as-is, where-is").
  bool _asIs = false;

  bool get _canAsIs => _existing?.hasCompletedCheckOut == true;
  bool get _usingAsIs => _canAsIs && _asIs;

  /// The team this check-in will belong to: the existing property's, or the one chosen.
  String? get _teamId => _existing != null ? _existing!.agencyId : _agency?.id;
  AgencyDetail? _team;
  String? _myId;
  String? _teamError;
  int _teamRun = 0;

  /// Team agents get no access through membership alone, so each is assigned here.
  final _assigned = <String>{};

  List<AgencyMember> get _teamAgents => [
    for (final member in _team?.members ?? const <AgencyMember>[])
      if (member.active && member.role == 'AGENT' && member.stakeholderId != _myId)
        member,
  ];

  bool get _keepsLandlord =>
      _existing?.lastLandlordName != null && _sameLandlord;

  bool get _previousMode =>
      _existing != null && _existing!.rooms.isNotEmpty && _usePreviousRooms;
  final _customRoom = TextEditingController();

  /// OneMap search for a new property's address. A later answer replaces an earlier
  /// one, never the reverse, and a failure leaves manual entry as it always was.
  final _lookup = TextEditingController();
  Timer? _lookupDelay;
  int _lookupRun = 0;
  bool _lookingUp = false;
  List<AddressMatch> _matches = const [];
  String? _lookupNote;
  int _draftRevision = 0;
  Future<void> _pendingDraftWrite = Future.value();

  static const _draftKey = 'new-check-in-draft';

  /// The rooms the check-in starts with, in walking order. Each gets the standard
  /// editable lines for its name and the furnishing level, as a room added later does.
  List<String> get _rooms => _previousMode
      ? [..._previousRooms, ..._custom]
      : buildWalkthroughRooms(
          profile: _profile,
          bedrooms: _bedrooms,
          bathrooms: _bathrooms,
          levels: _levels,
          spaces: _spaces,
          custom: _custom,
        );

  Future<void> _chooseExisting() async {
    final chosen = await Navigator.push<StartableProperty>(
      context,
      MaterialPageRoute(builder: (_) => PropertyPickerScreen(api: _api)),
    );
    if (chosen == null || !mounted) return;
    _change(() {
      _existing = chosen;
      _previousRooms
        ..clear()
        ..addAll(chosen.rooms);
      _usePreviousRooms = true;
      _sameLandlord = true;
      _asIs = false;
      _furnishingLevel ??= chosen.furnishingLevel;
      _error = null;
    });
    unawaited(_loadTeam());
  }

  final _fields = <String, TextEditingController>{
    for (final name in [
      'line1',
      'unit',
      'postalCode',
      'landlordName',
      'landlordEmail',
      'tenantName',
      'tenantEmail',
      'monthlyRent',
      'deposit',
    ])
      name: TextEditingController(),
  };
  late final _fieldFocus = {for (final key in _fields.keys) key: FocusNode()};
  final _furnishingFocus = FocusNode();
  String? _furnishingLevel;
  DateTime _startDate = DateTime.now();
  int _termYears = 2;
  late DateTime _endDate = tenancyEndDate(_startDate, _termYears);
  bool _busy = false;
  bool _restoringDraft = false;
  String? _error;
  bool _planLimitError = false;

  StoreBilling? get _billing =>
      widget.billing ?? AppleBilling.current ?? PlayBilling.current;

  Future<void> _openUpgrade() async {
    final billing = _billing;
    if (billing == null || !mounted) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => BillingScreen(
          api: _api,
          billing: billing,
          initialWorkspace: _teamId ?? 'personal',
        ),
      ),
    );
    if (mounted) {
      setState(() {
        _error = null;
        _planLimitError = false;
      });
    }
  }

  @override
  void initState() {
    super.initState();
    for (final controller in _fields.values) {
      controller.addListener(_saveDraft);
    }
    if (widget.initialProperty case final initial?) {
      _applyProfile(
        WalkthroughProfile.fromSuggestion(
          propertyType: initial.propertyType,
          allowHdb: !_malaysia,
        ),
        suggestedBedrooms: widget.initialBedrooms,
        suggestedBathrooms: widget.initialBathrooms,
      );
      _previousRooms
        ..clear()
        ..addAll(initial.rooms);
      _furnishingLevel ??= initial.furnishingLevel;
      _sameLandlord = initial.lastLandlordName != null;
      _applyInitialAgreement();
      unawaited(_loadTeam());
      unawaited(_hydrateInitialProperty());
    } else if (widget.initialAgreement != null) {
      _applyInitialAgreement();
      unawaited(_loadTeam());
    } else {
      unawaited(_restoreDraft().then((_) => _loadTeam()));
    }
  }

  void _applyInitialAgreement() {
    final data = widget.initialAgreement?.extracted;
    if (data == null) return;
    _restoringDraft = true;
    try {
      if (widget.initialProperty == null) {
        if (data.addressLine1 != null) _fields['line1']!.text = data.addressLine1!;
        if (data.unit != null) _fields['unit']!.text = data.unit!;
        if (data.postalCode != null) {
          _fields['postalCode']!.text = data.postalCode!;
        }
        if (data.propertyType != null) {
          _applyProfile(
            WalkthroughProfile.fromSuggestion(
              propertyType: data.propertyType,
              allowHdb: !_malaysia,
            ),
            suggestedBedrooms: widget.initialBedrooms,
            suggestedBathrooms: widget.initialBathrooms,
          );
        }
      }
      if (data.landlordName != null && _fields['landlordName']!.text.isEmpty) {
        _fields['landlordName']!.text = data.landlordName!;
      }
      if (data.landlordEmail != null && _fields['landlordEmail']!.text.isEmpty) {
        _fields['landlordEmail']!.text = data.landlordEmail!;
      }
      if (data.tenantName != null) _fields['tenantName']!.text = data.tenantName!;
      if (data.tenantEmail != null) {
        _fields['tenantEmail']!.text = data.tenantEmail!;
      }
      final rent = AgreementExtractedData.formatAmount(data.monthlyRent);
      if (rent != null) _fields['monthlyRent']!.text = rent;
      final dep = AgreementExtractedData.formatAmount(data.deposit);
      if (dep != null) _fields['deposit']!.text = dep;
      final parsedStart = AgreementExtractedData.parseIsoDate(data.startDate);
      final parsedEnd = AgreementExtractedData.parseIsoDate(data.endDate);
      if (parsedStart != null) {
        _startDate = parsedStart;
        if (parsedEnd != null && parsedEnd.isAfter(parsedStart)) {
          _endDate = parsedEnd;
          _termYears = matchingTenancyYears(_startDate, _endDate);
        } else {
          _endDate = tenancyEndDate(_startDate, _termYears);
        }
      } else if (parsedEnd != null && parsedEnd.isAfter(_startDate)) {
        _endDate = parsedEnd;
        _termYears = matchingTenancyYears(_startDate, _endDate);
      }
    } finally {
      _restoringDraft = false;
    }
  }

  Future<void> _attachInitialAgreement(String inspectionId) async {
    final files = widget.initialAgreementFiles;
    if (files == null || files.isEmpty) return;
    if (files.length > 1) {
      if (mounted) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          const SnackBar(
            content: Text(
              'Saved. Upload the full PDF agreement in Supporting documents when ready.',
            ),
          ),
        );
      }
      return;
    }
    var attached = false;
    try {
      final detail = await _api.inspection(inspectionId);
      final tenancyId = detail.tenancyRecordId;
      if (tenancyId != null && tenancyId.isNotEmpty) {
        attached = await _api.attachAgreementFileBestEffort(
          tenancyId: tenancyId,
          file: files.first,
          clientId: newCaptureId(),
        );
      }
    } catch (error) {
      debugPrint('Could not attach initial agreement to check-in: $error');
    }
    if (!attached && mounted) {
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(
        const SnackBar(
          content: Text(
            'Saved. Attach the agreement PDF in Supporting documents when ready.',
          ),
        ),
      );
    }
  }

  Future<void> _hydrateInitialProperty() async {
    final initial = widget.initialProperty;
    if (initial == null) return;
    try {
      final properties = await _api.startableProperties();
      if (!mounted || !_choosingExisting || _existing?.id != initial.id) {
        return;
      }
      final matched = properties
          .where((property) => property.id == initial.id)
          .firstOrNull;
      if (matched == null) return;
      final teamChanged = matched.agencyId != _existing?.agencyId;
      setState(() {
        _existing = matched;
        if (_previousRooms.isEmpty && matched.rooms.isNotEmpty) {
          _previousRooms
            ..clear()
            ..addAll(matched.rooms);
        }
        _furnishingLevel ??= matched.furnishingLevel;
        final typedLandlord =
            _fields['landlordName']!.text.trim().isNotEmpty ||
            _fields['landlordEmail']!.text.trim().isNotEmpty;
        if (matched.lastLandlordName != null && !typedLandlord) {
          _sameLandlord = true;
        }
      });
      if (teamChanged) unawaited(_loadTeam());
    } catch (error) {
      debugPrint('Hydrate initial property failed: $error');
    }
  }

  void _showError(String message, {bool planLimit = false}) {
    setState(() {
      _error = message;
      _planLimitError = planLimit;
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final ctx = _errorKey.currentContext;
      if (mounted && ctx != null) {
        unawaited(
          Scrollable.ensureVisible(
            ctx,
            alignment: 0.9,
            duration: const Duration(milliseconds: 220),
          ),
        );
      }
    });
  }

  @override
  void dispose() {
    for (final controller in _fields.values) {
      controller.dispose();
    }
    _customRoom.dispose();
    _lookup.dispose();
    _lookupDelay?.cancel();
    for (final node in _fieldFocus.values) {
      node.dispose();
    }
    _furnishingFocus.dispose();
    super.dispose();
  }

  /// An interrupted setup (a call, the app closed) comes back as it was left.
  Future<void> _restoreDraft() async {
    final revision = _draftRevision;
    final value = await _cache.read(_draftKey);
    // Typing while the read is in flight takes precedence over the saved copy.
    if (!mounted || revision != _draftRevision || value is! Map) return;
    final draft = value.cast<String, dynamic>();
    final fields = (draft['fields'] as Map?)?.cast<String, dynamic>() ?? {};
    _restoringDraft = true;
    try {
      for (final entry in _fields.entries) {
        entry.value.text = fields[entry.key] as String? ?? '';
      }
      setState(() {
        _clientId = draft['clientId'] as String? ?? _clientId;
        final savedProfile = WalkthroughProfile.fromCode(
          draft['profile'] as String?,
          allowHdb: widget.country != 'MY',
        );
        final type = draft['propertyType'] as String? ?? _propertyType;
        final profile =
            savedProfile ??
            WalkthroughProfile.fromSuggestion(
              propertyType: type,
              allowHdb: widget.country != 'MY',
            );
        _applyProfile(
          profile,
          guessedReason: draft['guessedReason'] as String?,
          hdbPrefilled: draft['hdbPrefilled'] as bool? ?? false,
        );
        _furnishingLevel = draft['furnishingLevel'] as String?;
        _startDate =
            DateTime.tryParse(draft['startDate'] as String? ?? '') ?? _startDate;
        _endDate =
            DateTime.tryParse(draft['endDate'] as String? ?? '') ?? _endDate;
        final savedYears = draft['termYears'];
        _termYears = savedYears == 0 ? 0 : matchingTenancyYears(_startDate, _endDate);
        _bedrooms = draft['bedrooms'] as int? ?? _bedrooms;
        _bathrooms = draft['bathrooms'] as int? ?? _bathrooms;
        final savedLevels = (draft['levels'] as List?)?.cast<String>();
        if (savedLevels != null) {
          _levels
            ..clear()
            ..addAll(savedLevels);
        }
        final savedSpaces =
            (draft['spaces'] as Map?)?.cast<String, dynamic>() ??
            (draft['extras'] as Map?)?.cast<String, dynamic>() ??
            {};
        for (final name in _spaces.keys) {
          _spaces[name] = savedSpaces[name] as bool? ?? _spaces[name]!;
        }
        _custom
          ..clear()
          ..addAll(((draft['custom'] as List?) ?? const []).cast<String>());
        _choosingExisting = draft['choosingExisting'] as bool? ?? false;
        final existing = draft['existing'];
        _existing = existing is Map
            ? StartableProperty.fromJson(existing.cast<String, dynamic>())
            : null;
        _previousRooms
          ..clear()
          ..addAll(
            ((draft['previousRooms'] as List?) ?? const []).cast<String>(),
          );
        _usePreviousRooms = draft['usePreviousRooms'] as bool? ?? true;
        _sameLandlord = draft['sameLandlord'] as bool? ?? true;
        _asIs = _existing?.hasCompletedCheckOut == true &&
            (draft['asIs'] as bool? ?? false);
        _assigned
          ..clear()
          ..addAll(((draft['assigned'] as List?) ?? const []).cast<String>());
        if (draft.containsKey('verifyParties')) {
          _verifyParties = draft['verifyParties'] as bool? ?? _verifyParties;
        }
        final savedRepresentedRole = draft['representedRole'] as String?;
        if (savedRepresentedRole == 'LANDLORD' ||
            savedRepresentedRole == 'TENANT') {
          _representedRole = savedRepresentedRole!;
        }
        if (draft.containsKey('counterpartyUnrepresented')) {
          _counterpartyUnrepresented =
              draft['counterpartyUnrepresented'] as bool? ??
              _counterpartyUnrepresented;
        }
      });
    } finally {
      _restoringDraft = false;
    }
  }

  /// A later answer replaces an earlier one, never the reverse. Failing to load leaves
  /// the form usable, because access can still be set on the property afterwards.
  Future<void> _loadTeam() async {
    if (!mounted) return;
    final id = _teamId;
    final run = ++_teamRun;
    setState(() {
      _team = null;
      _teamError = null;
    });
    if (id == null) return;
    try {
      final me = await _api.me();
      final team = await _api.agency(id);
      if (!mounted || run != _teamRun) return;
      setState(() {
        _myId = me.id;
        _team = team;
      });
    } catch (error) {
      if (mounted && run == _teamRun) {
        setState(() => _teamError = plainError(error));
      }
    }
  }

  void _saveDraft() {
    if (_restoringDraft) return;
    _draftRevision++;
    final snapshot = {
      'clientId': _clientId,
      'fields': {
        for (final entry in _fields.entries) entry.key: entry.value.text,
      },
      'propertyType': _propertyType,
      'profile': _profile.name,
      'guessedReason': _guessedReason,
      'hdbPrefilled': _hdbPrefilled,
      'furnishingLevel': _furnishingLevel,
      'termYears': _termYears,
      'startDate': _iso(_startDate),
      'endDate': _iso(_endDate),
      'bedrooms': _bedrooms,
      'bathrooms': _bathrooms,
      'levels': [..._levels],
      'spaces': {..._spaces},
      'custom': [..._custom],
      'choosingExisting': _choosingExisting,
      'existing': _existing?.toJson(),
      'previousRooms': [..._previousRooms],
      'usePreviousRooms': _usePreviousRooms,
      'sameLandlord': _sameLandlord,
      'asIs': _asIs,
      'assigned': [..._assigned],
      'verifyParties': _verifyParties,
      'representedRole': _representedRole,
      'counterpartyUnrepresented': _counterpartyUnrepresented,
    };
    // Each write waits for the one before, so an older copy never replaces a newer one.
    _pendingDraftWrite = _pendingDraftWrite.then((_) async {
      try {
        await _cache.write(_draftKey, snapshot);
      } catch (error) {
        debugPrint('Could not save the check-in draft: $error');
      }
    });
  }

  void _change(VoidCallback change) {
    setState(change);
    _saveDraft();
  }

  void _lookupChanged(String text) {
    _lookupDelay?.cancel();
    final query = text.trim();
    if (query.length < 2) {
      _lookupRun++;
      setState(() {
        _matches = const [];
        _lookupNote = null;
        _lookingUp = false;
      });
      return;
    }
    _lookupDelay = Timer(
      const Duration(milliseconds: 350),
      () => unawaited(_runLookup(query)),
    );
  }

  Future<void> _runLookup(String query) async {
    final run = ++_lookupRun;
    setState(() => _lookingUp = true);
    try {
      final matches = await _api.searchAddresses(query);
      if (!mounted || run != _lookupRun) return;
      setState(() {
        _matches = matches;
        _lookupNote = matches.isEmpty
            ? 'No Singapore address matches. Type it below.'
            : null;
      });
    } catch (error) {
      if (!mounted || run != _lookupRun) return;
      setState(() {
        _matches = const [];
        _lookupNote =
            'Could not look up addresses (${plainError(error)}) '
            'Type it below.';
      });
    } finally {
      if (mounted && run == _lookupRun) setState(() => _lookingUp = false);
    }
  }

  void _useAddress(AddressMatch match) {
    _lookupRun++;
    _lookupDelay?.cancel();
    _fields['line1']!.text = match.line1;
    _fields['postalCode']!.text = match.postalCode;
    _lookup.clear();
    FocusManager.instance.primaryFocus?.unfocus();
    _change(() {
      _matches = const [];
      _lookingUp = false;
      _lookupNote = 'Address filled in. Add the unit below if there is one.';
      if (match.suggestedPropertyType != null) {
        final suggested = WalkthroughProfile.fromSuggestion(
          propertyType: match.suggestedPropertyType,
          subType: match.suggestedSubType,
          allowHdb: !_malaysia,
        );
        _applyProfile(
          suggested,
          suggestedBedrooms: match.suggestedBedrooms,
          suggestedBathrooms: match.suggestedBathrooms,
          guessedReason: match.suggestionReason ?? '',
          hdbPrefilled:
              suggested == WalkthroughProfile.hdb &&
              (match.suggestedBedrooms != null ||
                  match.suggestedBathrooms != null),
        );
      }
    });
  }

  /// Fills a party's name and email from someone this account already works with.
  /// The fields stay editable; the email decides who the person is.
  Future<void> _chooseContact(String role) async {
    final contact = await Navigator.push<Contact>(
      context,
      MaterialPageRoute(
        builder: (_) => ContactPickerScreen(api: _api, role: role),
      ),
    );
    if (contact == null || !mounted) return;
    final prefix = role == 'LANDLORD' ? 'landlord' : 'tenant';
    _fields['${prefix}Name']!.text = contact.name;
    _fields['${prefix}Email']!.text = contact.email ?? '';
  }

  void _addCustomRoom() {
    final name = _customRoom.text.trim();
    if (name.isEmpty) return;
    _customRoom.clear();
    _change(() => _custom.add(name));
  }

  String _iso(DateTime date) =>
      '${date.year.toString().padLeft(4, '0')}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';

  Future<void> _pickDate(bool start) async {
    final selected = await pickTenancyDate(context, start ? _startDate : _endDate);
    if (selected != null && mounted) {
      _change(() {
        if (start) {
          _startDate = selected;
          if (_termYears > 0) _endDate = tenancyEndDate(selected, _termYears);
        } else {
          _termYears = 0;
          _endDate = selected;
        }
      });
    }
  }

  Future<void> _chooseWorkspace() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
      _planLimitError = false;
    });
    try {
      final index = await _api.agencies();
      if (!mounted) return;
      final selection = await showKiviloDrawer<String>(
        context: context,
        builder: (context) => KiviloDrawer(
          title: Text(t.newWhoOwns),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                title: Text(t.workNoTeam),
                subtitle: Text(t.newPersonalDetail),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.pop(context, 'personal'),
              ),
              for (final agency in index.agencies)
                ListTile(
                  title: Text(agency.name),
                  subtitle: Text(t.newTeamDetail),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.pop(context, agency.id),
                ),
              if (index.agencies.isEmpty) Text(t.newCreateTeamHint),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: Text(t.cancel),
            ),
          ],
        ),
      );
      if (selection != null && mounted) {
        setState(
          () => _agency = selection == 'personal'
              ? null
              : index.agencies.firstWhere((agency) => agency.id == selection),
        );
        unawaited(_loadTeam());
      }
    } catch (error) {
      if (mounted) {
        _showError(plainError(error), planLimit: isPlanLimitError(error));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _create() async {
    FocusManager.instance.primaryFocus?.unfocus();
    final invalid = _form.currentState!.validateGranularly();
    if (invalid.isNotEmpty) {
      double top(FormFieldState<Object?> state) =>
          (state.context.findRenderObject()! as RenderBox)
              .localToGlobal(Offset.zero)
              .dy;
      final first = invalid.reduce((a, b) => top(a) <= top(b) ? a : b);
      final field = first.widget;
      if (field is TextFormField) {
        _fieldFocus.entries
            .firstWhere(
              (entry) => identical(_fields[entry.key], field.controller),
            )
            .value
            .requestFocus();
      } else {
        _furnishingFocus.requestFocus();
      }
      await WidgetsBinding.instance.endOfFrame;
      if (first.mounted) {
        await Scrollable.ensureVisible(
          first.context,
          alignment: 0.12,
          duration: const Duration(milliseconds: 220),
        );
      }
      return;
    }
    if (_choosingExisting && _existing == null) {
      _showError(t.selectPropertyFirst);
      return;
    }
    if (!_endDate.isAfter(_startDate)) {
      _showError(t.newEndAfterStart);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
      _planLimitError = false;
    });
    try {
      String value(String key) => _fields[key]!.text.trim();
      final memberIds = [
        for (final member in _teamAgents)
          if (_assigned.contains(member.stakeholderId)) member.stakeholderId,
      ];
      final id = await _api.createInspection({
        if (_existing case final property?) ...{
          // The property keeps its own address, type and workspace.
          'propertyId': property.id,
          'agencyId': ?property.agencyId,
        } else ...{
          'agencyId': ?_agency?.id,
          'line1': value('line1'),
          'unit': value('unit').isEmpty ? null : value('unit'),
          'postalCode': value('postalCode'),
          'propertyType': _propertyType,
          'country': widget.country,
        },
        'furnishingLevel': _furnishingLevel,
        if (_keepsLandlord)
          'sameLandlord': true
        else ...{
          'landlordName': value('landlordName'),
          'landlordEmail': value('landlordEmail').isEmpty
              ? null
              : value('landlordEmail'),
        },
        'tenantName': value('tenantName'),
        'tenantEmail': value('tenantEmail').isEmpty
            ? null
            : value('tenantEmail'),
        'startDate': _iso(_startDate),
        'endDate': _iso(_endDate),
        'preservesBlankAmounts': true,
        'monthlyRent': value('monthlyRent'),
        'deposit': value('deposit'),
        'clientId': _clientId,
        if (_usingAsIs) ...{
          'asIs': true,
          'asIsFromInspectionId': _existing!.latestCompletedCheckOutId,
        } else
          'rooms': _rooms,
        if (_offersVerification) ...{
          'verifyParties': _verifyParties,
          if (_verifyParties) ...{
            'representedRole': _representedRole,
            'counterpartyUnrepresented': _counterpartyUnrepresented,
          },
        },
        if (memberIds.isNotEmpty) 'memberIds': memberIds,
      });
      await _pendingDraftWrite;
      try {
        await _cache.remove(_draftKey);
      } catch (error) {
        // The check-in exists; a stale local draft must not look like a failed create.
        debugPrint('Could not clear the check-in draft: $error');
      }
      await _attachInitialAgreement(id);
      if (mounted) Navigator.pop(context, id);
    } catch (error) {
      if (mounted) {
        _showError(plainError(error), planLimit: isPlanLimitError(error));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _textField(
    String key,
    String label, {
    bool required = false,
    TextInputType? keyboardType,
    String? hint,
  }) => TextFormField(
    controller: _fields[key],
    focusNode: _fieldFocus[key],
    decoration: InputDecoration(
      labelText: required ? t.fieldRequired(label) : t.fieldOptional(label),
      hintText: hint,
    ),
    keyboardType: keyboardType,
    onTapOutside: (_) => FocusManager.instance.primaryFocus?.unfocus(),
    validator: (value) {
      final text = value?.trim() ?? '';
      if (required && text.isEmpty) return t.fieldIsRequired(label);
      if (text.isNotEmpty &&
          keyboardType == TextInputType.emailAddress &&
          !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(text)) {
        return t.fieldInvalidEmail;
      }
      if (text.isNotEmpty &&
          (key == 'monthlyRent' || key == 'deposit') &&
          !RegExp(r'^\d{1,8}(\.\d{1,2})?$').hasMatch(text)) {
        return t.fieldInvalidAmount(_currency);
      }
      if (key == 'postalCode' &&
          _malaysia &&
          !RegExp(r'^\d{5}$').hasMatch(text)) {
        return t.malaysianPostcodeLength;
      }
      return null;
    },
  );

  String get _teamLabel {
    final name = _existing != null ? _existing!.agencyName : _agency?.name;
    return name == null ? t.workNoTeam : t.newWorkspace(name);
  }

  @override
  Widget build(BuildContext context) => ProductScreen(
    screen: ProductScreenName.newInspection,
    child: Scaffold(
      appBar: AppBar(title: Text(t.newCheckIn)),
      body: KiviloContent(
        maxWidth: 720,
        child: Form(
          key: _form,
          child: SingleChildScrollView(
            padding: kiviloScreenPadding,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  t.newEssentials,
                  style: Theme.of(context).textTheme.headlineMedium,
                ),
                const SizedBox(height: 6),
                Text(
                  t.setUpThePropertyTheTenancyAnd,
                  style: Theme.of(context).textTheme.bodyMedium,
                ),
                if (widget.initialAgreement case final agreement?
                    when agreement.flags.isNotEmpty) ...[
                  const SizedBox(height: 16),
                  _AgreementHeadsUpBanner(agreement: agreement),
                ],
                const SizedBox(height: 20),
                OutlinedButton(
                  onPressed: _busy || _existing != null
                      ? null
                      : _chooseWorkspace,
                  child: Text(_teamLabel),
                ),
                const SizedBox(height: 8),
                Text(
                  _existing != null
                      ? t.aNewTenancyStaysInThePropertys
                      : _agency == null
                      ? t.newPrivate
                      : t.newTeamResponsible,
                ),
                if (_teamId != null) ..._accessSection(),
                const SizedBox(height: kiviloSectionGap),
                KiviloSectionHeading(
                  title: t.newProperty,
                  subtitle: t.newPropertyDetail,
                ),
                const SizedBox(height: kiviloHeadingGap),
                KiviloSegmentedControl<bool>(
                  value: _choosingExisting,
                  options: [
                    KiviloSegmentOption(
                      value: false,
                      label: t.newPropertyLabel,
                    ),
                    KiviloSegmentOption(value: true, label: t.existingProperty),
                  ],
                  onChanged: _busy
                      ? null
                      : (value) {
                          _change(() {
                            _choosingExisting = value!;
                            if (!value) {
                              _existing = null;
                              _asIs = false;
                            }
                          });
                          if (value == false) unawaited(_loadTeam());
                          if (value! && _existing == null) {
                            unawaited(_chooseExisting());
                          }
                        },
                ),
                const SizedBox(height: 12),
                if (_choosingExisting) ...[
                  if (_existing case final property?) ...[
                    Card(
                      child: ListTile(
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 6,
                        ),
                        title: Text(property.address),
                        subtitle: property.lastTenant.trim().isEmpty
                            ? null
                            : Text(t.previousTenantName(property.lastTenant)),
                        trailing: TextButton(
                          onPressed: _busy ? null : _chooseExisting,
                          child: Text(t.change),
                        ),
                      ),
                    ),
                    if (property.hasCompletedCheckOut) ...[
                      const SizedBox(height: 12),
                      Card(
                        margin: EdgeInsets.zero,
                        child: SwitchListTile(
                          contentPadding: const EdgeInsets.fromLTRB(
                            16,
                            6,
                            12,
                            6,
                          ),
                          title: Text(t.asIsSwitchTitle),
                          subtitle: Text(
                            property.latestCompletedCheckOutPhotoCount > 0
                                ? t.asIsSwitchSubtitle(
                                    calendarDate(
                                      property.latestCompletedCheckOutDate ??
                                          property.lastEndDate,
                                    ),
                                    property.latestCompletedCheckOutPhotoCount,
                                  )
                                : t.asIsSwitchSubtitleNoPhotos(
                                    calendarDate(
                                      property.latestCompletedCheckOutDate ??
                                          property.lastEndDate,
                                    ),
                                  ),
                          ),
                          value: _asIs,
                          onChanged: _busy
                              ? null
                              : (value) => _change(() => _asIs = value),
                        ),
                      ),
                    ],
                  ] else
                    OutlinedButton(
                      onPressed: _busy ? null : _chooseExisting,
                      child: Text(t.chooseAProperty),
                    ),
                ] else ...[
                  // OneMap knows Singapore addresses only.
                  if (!_malaysia)
                    TextField(
                      controller: _lookup,
                      readOnly: _busy,
                      textInputAction: TextInputAction.search,
                      decoration: InputDecoration(
                        labelText: t.findTheAddressOptional,
                        hintText: t.postalCodeBuildingOrStreet,
                        suffixIcon: _lookingUp
                            ? const Padding(
                                padding: EdgeInsets.all(14),
                                child: SizedBox.square(
                                  dimension: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                  ),
                                ),
                              )
                            : null,
                      ),
                      onChanged: _lookupChanged,
                    ),
                  if (!_malaysia && _matches.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Card(
                      clipBehavior: Clip.antiAlias,
                      child: Column(
                        children: [
                          for (final (index, match) in _matches.indexed) ...[
                            if (index > 0) const Divider(height: 1),
                            ListTile(
                              title: Text(match.line1),
                              subtitle: Text(
                                [
                                  ?match.building,
                                  'Singapore ${match.postalCode}',
                                  ?match.suggestionReason,
                                ].join(', '),
                              ),
                              onTap: _busy ? null : () => _useAddress(match),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                  if (!_malaysia && _lookupNote != null) ...[
                    const SizedBox(height: 6),
                    Text(
                      _lookupNote!,
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ],
                  if (!_malaysia) const SizedBox(height: 12),
                  _textField(
                    'line1',
                    'Address',
                    required: true,
                    hint: _malaysia ? t.buildingOrStreetAreaAndCity : null,
                  ),
                  const SizedBox(height: 12),
                  _textField('unit', 'Unit'),
                  const SizedBox(height: 12),
                  _textField(
                    'postalCode',
                    _malaysia ? 'Postcode' : 'Postal code',
                    required: true,
                    keyboardType: TextInputType.number,
                  ),
                  const SizedBox(height: 12),
                  KiviloSelectField<WalkthroughProfile>(
                    label: t.newPropertyTypeRequired,
                    sheetTitle: 'Choose a property type',
                    value: _profile,
                    options: [
                      _malaysia
                          ? KiviloSelectOption(
                              value: WalkthroughProfile.condo,
                              label: t.condominium,
                              description:
                                  t.condominiumServicedResidenceOrApartment,
                              icon: Icons.apartment_rounded,
                            )
                          : KiviloSelectOption(
                              value: WalkthroughProfile.condo,
                              label: t.propertyTypePrivate,
                              description: t.propertyTypePrivateDetail,
                              icon: Icons.apartment_rounded,
                            ),
                      // Public housing is Singapore's; the server refuses it in Malaysia.
                      if (!_malaysia)
                        KiviloSelectOption(
                          value: WalkthroughProfile.hdb,
                          label: 'HDB',
                          description: t.propertyTypeHdbDetail,
                          icon: Icons.location_city_rounded,
                        ),
                      KiviloSelectOption(
                        value: WalkthroughProfile.landed,
                        label: t.propertyTypeLanded,
                        description: t.propertyTypeLandedDetail,
                        icon: Icons.home_rounded,
                      ),
                      if (!_malaysia)
                        KiviloSelectOption(
                          value: WalkthroughProfile.gcb,
                          label: t.propertyTypeGcb,
                          description: t.propertyTypeGcbDetail,
                          icon: Icons.home_rounded,
                        ),
                      KiviloSelectOption(
                        value: WalkthroughProfile.commercial,
                        label: t.propertyTypeCommercial,
                        description: t.propertyTypeCommercialDetail,
                        icon: Icons.store_rounded,
                      ),
                    ],
                    onChanged: (value) => _change(() => _applyProfile(value)),
                  ),
                  if (_guessedReason != null) ...[
                    const SizedBox(height: 6),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Padding(
                          padding: const EdgeInsets.only(top: 1),
                          child: Icon(
                            Icons.info_outline,
                            size: 15,
                            color: context.kivilo.accent,
                          ),
                        ),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(
                            _guessedReason!.isEmpty
                                ? t.guessedFromAddress
                                : t.guessedFromAddressReason(_guessedReason!),
                            style: Theme.of(context).textTheme.bodySmall
                                ?.copyWith(color: context.kivilo.accent),
                          ),
                        ),
                      ],
                    ),
                  ],
                  if (!_malaysia && _profile.isLanded) ...[
                    const SizedBox(height: 10),
                    KiviloSegmentedControl<WalkthroughProfile>(
                      value: _profile,
                      options: [
                        KiviloSegmentOption(
                          value: WalkthroughProfile.landed,
                          label: t.landedHouse,
                        ),
                        KiviloSegmentOption(
                          value: WalkthroughProfile.gcb,
                          label: t.gcbShort,
                        ),
                      ],
                      onChanged: _busy
                          ? null
                          : (value) {
                              if (value != null && value != _profile) {
                                _change(() => _applyProfile(value));
                              }
                            },
                    ),
                  ],
                ],
                const SizedBox(height: 20),
                FormField<String>(
                  validator: (_) =>
                      _furnishingLevel == null ? t.chooseFurnishingLevel : null,
                  builder: (field) => Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        t.newFurnishing,
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                      const SizedBox(height: 4),
                      Text(
                        t.roomsStartWithEditableInventoryRowsSuited,
                        style: Theme.of(context).textTheme.bodyMedium,
                      ),
                      if (field.errorText != null)
                        Semantics(
                          liveRegion: true,
                          child: Text(
                            field.errorText!,
                            style: TextStyle(
                              color: Theme.of(context).colorScheme.error,
                            ),
                          ),
                        ),
                      RadioGroup<String>(
                        groupValue: _furnishingLevel,
                        onChanged: (value) => _change(() {
                          _furnishingLevel = value;
                          field.didChange(value);
                          if (field.hasError) field.validate();
                          _error = null;
                        }),
                        child: Column(
                          children: [
                            RadioListTile<String>(
                              focusNode: _furnishingFocus,
                              value: 'FULLY_FURNISHED',
                              title: Text(t.newFullyFurnished),
                              contentPadding: EdgeInsets.zero,
                            ),
                            RadioListTile<String>(
                              value: 'PARTIALLY_FURNISHED',
                              title: Text(t.partiallyFurnished),
                              contentPadding: EdgeInsets.zero,
                            ),
                            RadioListTile<String>(
                              value: 'UNFURNISHED',
                              title: Text(t.unfurnished),
                              contentPadding: EdgeInsets.zero,
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 32),
                const Divider(),
                const SizedBox(height: kiviloSectionGap),
                ..._roomsSection(),
                const SizedBox(height: 32),
                const Divider(),
                const SizedBox(height: kiviloSectionGap),
                KiviloSectionHeading(
                  title: t.newPeople,
                  subtitle: t.newPeopleDetail,
                ),
                const SizedBox(height: kiviloHeadingGap),
                if (_existing?.lastLandlordName case final name?)
                  CheckboxListTile(
                    value: _sameLandlord,
                    title: Text(t.sameLandlordAsLastTime),
                    subtitle: Text(
                      [name, ?_existing!.lastLandlordEmail].join(', '),
                    ),
                    contentPadding: EdgeInsets.zero,
                    onChanged: _busy
                        ? null
                        : (value) => _change(() => _sameLandlord = value!),
                  ),
                if (!_keepsLandlord) ...[
                  _textField('landlordName', t.newLandlordName, required: true),
                  const SizedBox(height: 12),
                  _textField(
                    'landlordEmail',
                    t.newLandlordEmail,
                    keyboardType: TextInputType.emailAddress,
                  ),
                  const SizedBox(height: 12),
                  TextButton(
                    onPressed: _busy ? null : () => _chooseContact('LANDLORD'),
                    child: Text(t.chooseFromYourContacts),
                  ),
                ],
                const SizedBox(height: 12),
                _textField('tenantName', t.newTenantName, required: true),
                const SizedBox(height: 12),
                _textField(
                  'tenantEmail',
                  t.newTenantEmail,
                  keyboardType: TextInputType.emailAddress,
                ),
                const SizedBox(height: 12),
                TextButton(
                  onPressed: _busy ? null : () => _chooseContact('TENANT'),
                  child: Text(t.chooseFromYourContacts),
                ),
                if (_offersVerification) ...[
                  const SizedBox(height: 16),
                  Card(
                    margin: EdgeInsets.zero,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        SwitchListTile(
                          contentPadding: const EdgeInsets.fromLTRB(
                            16,
                            6,
                            12,
                            6,
                          ),
                          title: Text(t.verifyBothPartiesCea),
                          subtitle: Text(
                            _verifyParties
                                ? (_counterpartyUnrepresented
                                          ? 'Kivilo emails your client and the unrepresented ${_representedRole == 'LANDLORD' ? 'tenant' : 'landlord'} a short identity form and screens them. CEA requires this before the tenancy is signed.'
                                          : 'Kivilo emails your ${_representedRole == 'LANDLORD' ? 'landlord' : 'tenant'} a short identity form and screens them. CEA requires this before the tenancy is signed.') +
                                      (widget.freeChecksLeft == null
                                          ? ''
                                          : ' Uses ${_counterpartyUnrepresented ? 2 : 1} of your ${widget.freeChecksLeft} free client checks.')
                                : 'Kivilo emails a short identity form and screens them. CEA requires this before the tenancy is signed.'
                                      '${widget.freeChecksLeft == null ? '' : ' Uses up to 2 of your ${widget.freeChecksLeft} free client checks.'}',
                          ),
                          value: _verifyParties,
                          onChanged: _busy
                              ? null
                              : (value) => _change(() => _verifyParties = value),
                        ),
                        if (_verifyParties) ...[
                          const Divider(height: 1),
                          Padding(
                            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Text(
                                  'Who do you represent?',
                                  style: Theme.of(
                                    context,
                                  ).textTheme.labelMedium,
                                ),
                                const SizedBox(height: 8),
                                KiviloSegmentedControl<String>(
                                  value: _representedRole,
                                  options: const [
                                    KiviloSegmentOption(
                                      value: 'LANDLORD',
                                      label: 'Landlord',
                                    ),
                                    KiviloSegmentOption(
                                      value: 'TENANT',
                                      label: 'Tenant',
                                    ),
                                  ],
                                  onChanged: _busy
                                      ? null
                                      : (value) {
                                          if (value != null) {
                                            _change(
                                              () => _representedRole = value,
                                            );
                                          }
                                        },
                                ),
                              ],
                            ),
                          ),
                          CheckboxListTile(
                            contentPadding: const EdgeInsets.fromLTRB(
                              16,
                              0,
                              12,
                              6,
                            ),
                            controlAffinity: ListTileControlAffinity.leading,
                            dense: true,
                            value: _counterpartyUnrepresented,
                            title: Text(
                              '${_representedRole == 'LANDLORD' ? 'Tenant' : 'Landlord'} is unrepresented (verify them too)',
                            ),
                            onChanged: _busy
                                ? null
                                : (value) {
                                    if (value != null) {
                                      _change(
                                        () =>
                                            _counterpartyUnrepresented = value,
                                      );
                                    }
                                  },
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 32),
                const Divider(),
                const SizedBox(height: kiviloSectionGap),
                KiviloSectionHeading(
                  title: t.newTenancy,
                  subtitle: t.newTenancyDetail,
                ),
                const SizedBox(height: kiviloHeadingGap),
                TenancyLengthPicker(
                  years: _termYears,
                  onChanged: _busy ? null : (years) => _change(() {
                    _termYears = years;
                    if (years > 0) _endDate = tenancyEndDate(_startDate, years);
                  }),
                ),
                const SizedBox(height: 12),
                LayoutBuilder(
                  builder: (context, constraints) {
                    final scale =
                        MediaQuery.textScalerOf(context).scale(14) / 14;
                    final starts = _dateCard(
                      t.newStarts,
                      _startDate,
                      () => _pickDate(true),
                    );
                    final ends = _dateCard(
                      t.newEnds,
                      _endDate,
                      () => _pickDate(false),
                    );
                    if (constraints.maxWidth < 340 || scale >= 1.4) {
                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          starts,
                          const SizedBox(height: 12),
                          ends,
                        ],
                      );
                    }
                    return Row(
                      children: [
                        Expanded(child: starts),
                        const SizedBox(width: 12),
                        Expanded(child: ends),
                      ],
                    );
                  },
                ),
                const SizedBox(height: 16),
                _textField(
                  'monthlyRent',
                  t.newMonthlyRent(_currency),
                  keyboardType: TextInputType.number,
                ),
                const SizedBox(height: 12),
                _textField(
                  'deposit',
                  t.newDeposit(_currency),
                  keyboardType: TextInputType.number,
                ),
                const SizedBox(height: 20),
                if (_error != null)
                  KiviloNotice(
                    key: _errorKey,
                    tone: KiviloTone.error,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          _error!,
                          style: TextStyle(color: context.kivilo.red),
                        ),
                        if (_planLimitError && _billing != null) ...[
                          const SizedBox(height: 12),
                          FilledButton(
                            onPressed: _busy ? null : _openUpgrade,
                            child: Text(t.upgradeToPro),
                          ),
                        ],
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
      bottomNavigationBar: AnimatedPadding(
        duration: const Duration(milliseconds: 150),
        curve: Curves.easeOut,
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        child: KiviloActionFooter(
          child: FilledButton(
            onPressed: _busy ? null : _create,
            child: Text(_busy ? t.creating : t.newCreate),
          ),
        ),
      ),
    ),
  );

  List<Widget> _accessSection() {
    final team = _team;
    Widget fixed(String name, String role) => CheckboxListTile(
      value: true,
      title: Text(name),
      subtitle: Text(role),
      contentPadding: EdgeInsets.zero,
      onChanged: null,
    );
    return [
      const SizedBox(height: kiviloSectionGap),
      const KiviloSectionHeading(
        title: 'Property access',
        subtitle: 'Team agents can open it only if you tick them here',
      ),
      const SizedBox(height: kiviloHeadingGap),
      if (_teamError != null) ...[
        KiviloNotice(
          tone: KiviloTone.warning,
          child: Text(
            'Could not load the team (${_teamError!}) '
            'You can still create this and share it from the property.',
          ),
        ),
        const SizedBox(height: kiviloButtonGap),
        OutlinedButton(
          onPressed: _busy ? null : _loadTeam,
          child: const Text('Try again'),
        ),
      ] else if (team == null)
        const LinearProgressIndicator()
      else ...[
        for (final member in team.members)
          if (member.active && member.stakeholderId == _myId)
            fixed('${member.name} (you)', 'Responsible agent'),
        for (final member in team.members)
          if (member.active &&
              member.role != 'AGENT' &&
              member.stakeholderId != _myId)
            fixed(
              member.name,
              'Team ${agencyRoleLabel(member.role).toLowerCase()}, sees all team properties',
            ),
        for (final member in _teamAgents)
          CheckboxListTile(
            value: _assigned.contains(member.stakeholderId),
            title: Text(member.name),
            subtitle: Text(member.email ?? 'Team agent'),
            contentPadding: EdgeInsets.zero,
            onChanged: _busy
                ? null
                : (selected) => _change(() {
                    if (selected == true) {
                      _assigned.add(member.stakeholderId);
                    } else {
                      _assigned.remove(member.stakeholderId);
                    }
                  }),
          ),
        if (_teamAgents.isEmpty)
          const Text('No other agents in this team yet.'),
      ],
    ];
  }

  List<Widget> _roomsSection() {
    if (_usingAsIs) {
      return [
        KiviloSectionHeading(
          title: t.stepRooms,
          subtitle: t.asIsBannerTitle,
        ),
        const SizedBox(height: kiviloHeadingGap),
        KiviloNotice(
          tone: KiviloTone.info,
          child: Text(t.asIsRoomsHint),
        ),
      ];
    }
    final text = Theme.of(context).textTheme;
    final rooms = _rooms;
    return [
      KiviloSectionHeading(
        title: t.stepRooms,
        subtitle: t.eachStartsWithStandardLinesYouCan,
      ),
      const SizedBox(height: kiviloHeadingGap),
      if (_existing?.rooms.isNotEmpty == true)
        CheckboxListTile(
          value: _usePreviousRooms,
          title: Text(t.startWithTheRoomsFromTheLast),
          subtitle: Text(t.namesOnlyThisCheckInRecordsIts),
          contentPadding: EdgeInsets.zero,
          onChanged: _busy
              ? null
              : (value) => _change(() => _usePreviousRooms = value!),
        ),
      if (!_previousMode) ...[
        if (_profile.isLanded) ...[
          Text(t.walkthroughLevels, style: text.bodySmall),
          const SizedBox(height: 4),
          Text(t.walkthroughLevelsHint, style: text.bodyMedium),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final level in landedLevelOptions)
                ChoiceChip(
                  label: Text(level),
                  selected: _levels.contains(level),
                  showCheckmark: true,
                  onSelected: _busy
                      ? null
                      : (selected) => _change(() {
                          if (selected) {
                            _levels.add(level);
                          } else {
                            _levels.remove(level);
                          }
                        }),
                ),
            ],
          ),
          const SizedBox(height: 16),
        ],
        if (_profile.hasBedrooms) ...[
          if (_hdbPrefilled) ...[
            Row(
              children: [
                Icon(
                  Icons.check_circle_outline,
                  size: 16,
                  color: context.kivilo.inkSecondary,
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(t.walkthroughHdbPrefilled, style: text.bodySmall),
                ),
              ],
            ),
            const SizedBox(height: 10),
          ],
          Text(t.bedrooms, style: text.bodySmall),
          const SizedBox(height: 6),
          _roomCountPicker(
            value: _bedrooms,
            min: 0,
            max: _profile.isLanded ? 6 : 5,
            onChanged: _busy
                ? null
                : (value) => _change(() {
                    _bedrooms = value;
                    _hdbPrefilled = false;
                  }),
          ),
          const SizedBox(height: 12),
          Text(t.bathrooms, style: text.bodySmall),
          const SizedBox(height: 6),
          _roomCountPicker(
            value: _bathrooms,
            min: 1,
            max: _profile.isLanded ? 6 : 4,
            onChanged: _busy
                ? null
                : (value) => _change(() {
                    _bathrooms = value;
                    _hdbPrefilled = false;
                  }),
          ),
          const SizedBox(height: 12),
        ],
        Text(t.walkthroughSpaces, style: text.bodySmall),
        const SizedBox(height: 4),
        for (final name in _spaces.keys)
          CheckboxListTile(
            value: _spaces[name],
            title: Text(name),
            contentPadding: EdgeInsets.zero,
            onChanged: _busy
                ? null
                : (value) => _change(() => _spaces[name] = value!),
          ),
      ],
      Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: TextField(
              controller: _customRoom,
              readOnly: _busy,
              textCapitalization: TextCapitalization.sentences,
              decoration: InputDecoration(
                labelText: t.anotherRoomOptional,
                hintText: t.forExampleStudy,
              ),
              onSubmitted: (_) => _addCustomRoom(),
            ),
          ),
          const SizedBox(width: 8),
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: TextButton.icon(
              onPressed: _busy ? null : _addCustomRoom,
              icon: const Icon(Icons.add),
              label: Text(t.add),
            ),
          ),
        ],
      ),
      const SizedBox(height: 16),
      Text(
        rooms.isEmpty
            ? t.noRoomsYetYouCanAddThem
            : '${rooms.length} ${rooms.length == 1 ? t.roomLabel : t.rooms} to set up',
        style: text.bodySmall,
      ),
      if (rooms.isNotEmpty) ...[
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final (index, name) in rooms.indexed)
              _previousMode && index < _previousRooms.length
                  ? InputChip(
                      label: Text(name),
                      deleteIcon: const Icon(Icons.close, size: 18),
                      onDeleted: _busy
                          ? null
                          : () => _change(() => _previousRooms.removeAt(index)),
                    )
                  : index >= rooms.length - _custom.length
                  ? InputChip(
                      label: Text(name),
                      deleteIcon: const Icon(Icons.close, size: 18),
                      onDeleted: _busy
                          ? null
                          : () => _change(
                              () => _custom.removeAt(
                                index - (rooms.length - _custom.length),
                              ),
                            ),
                    )
                  : Chip(label: Text(name)),
          ],
        ),
      ],
    ];
  }

  Widget _roomCountPicker({
    required int value,
    required int min,
    required int max,
    required ValueChanged<int>? onChanged,
  }) {
    final options = [
      for (var count = min; count <= max; count++)
        KiviloSegmentOption(value: count, label: '$count'),
    ];
    return LayoutBuilder(
      builder: (context, constraints) {
        final scale = MediaQuery.textScalerOf(context).scale(14) / 14;
        final perSegment = (constraints.maxWidth - 6) / options.length;
        final fitsSegmented =
            options.length <= 6 && perSegment >= 48.0 && scale < 1.35;
        if (fitsSegmented) {
          return KiviloSegmentedControl<int>(
            value: value,
            options: options,
            onChanged: onChanged == null ? null : (v) => onChanged(v!),
          );
        }
        return Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final option in options)
              ConstrainedBox(
                constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
                child: ChoiceChip(
                  label: Text(option.label),
                  selected: value == option.value,
                  showCheckmark: false,
                  materialTapTargetSize: MaterialTapTargetSize.padded,
                  onSelected: onChanged == null
                      ? null
                      : (selected) {
                          if (selected) onChanged(option.value);
                        },
                ),
              ),
          ],
        );
      },
    );
  }

  Widget _dateCard(String label, DateTime date, VoidCallback onTap) {
    final kivilo = context.kivilo;
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: Theme.of(context).textTheme.bodySmall),
              const SizedBox(height: 6),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      _iso(date),
                      style: TextStyle(
                        color: kivilo.ink,
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                  ),
                  Icon(
                    Icons.calendar_today_outlined,
                    size: 17,
                    color: kivilo.inkSecondary,
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _AgreementHeadsUpBanner extends StatelessWidget {
  const _AgreementHeadsUpBanner({required this.agreement});

  final AgreementExtractResult agreement;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return KiviloNotice(
      tone: KiviloTone.warning,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(Icons.warning_amber_outlined, size: 18, color: kivilo.amber),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Heads up from agreement',
                  style: text.titleSmall?.copyWith(
                    color: kivilo.amber,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          for (var i = 0; i < agreement.flags.length; i++) ...[
            if (i > 0) const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 4,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(
                  agreement.flags[i].title,
                  style: text.titleSmall?.copyWith(
                    color: kivilo.ink,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                if (agreement.flags[i].clauseRef != null)
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 7,
                      vertical: 2,
                    ),
                    decoration: BoxDecoration(
                      color: kivilo.amber.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(99),
                    ),
                    child: Text(
                      agreement.flags[i].clauseRef!,
                      style: text.labelSmall?.copyWith(
                        color: kivilo.amber,
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                  ),
              ],
            ),
            if (agreement.flags[i].detail.isNotEmpty) ...[
              const SizedBox(height: 2),
              Text(
                agreement.flags[i].detail,
                style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
              ),
            ],
          ],
          const SizedBox(height: 10),
          Text(
            agreement.disclaimer,
            style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
          ),
        ],
      ),
    );
  }
}
