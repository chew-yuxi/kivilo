import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../models/agency.dart';
import '../models/maintenance.dart';
import '../services/api.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_theme.dart';
import 'tenancy_access_screen.dart';
import 'branding_drawer.dart';

class TeamScreen extends StatefulWidget {
  const TeamScreen({super.key, this.api, this.selectWorkspace = false});
  final bool selectWorkspace;
  final Api? api;
  @override
  State<TeamScreen> createState() => _TeamScreenState();
}

class _TeamScreenState extends State<TeamScreen> {
  late final _api = widget.api ?? Api();
  late Loading<AgencyIndex> _loading = _api.load(
    _api.agencies,
    retainKey: 'agencies',
  );
  bool _busy = false;
  String? _error;

  Future<void> _refresh() async {
    final next = _api.load(
      _api.agencies,
      savedFirst: false,
      retainKey: 'agencies',
    );
    setState(() {
      _loading = next;
    });
    await next.fresh;
  }

  Future<void> _answer(AgencyInvitation invitation, bool accept) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await _api.answerAgencyInvitation(
        invitation.agencyId,
        invitation.id,
        accept: accept,
      );
      await _refresh();
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _create() async {
    final name = await _nameDrawer(
      context,
      title: t.teamCreateTitle,
      initial: '',
    );
    if (!mounted || name == null || _busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final agency = await _api.createAgency(name);
      if (!mounted) return;
      await _open(agency.id);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _open(String id) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => TeamDetailScreen(id: id, api: _api),
      ),
    );
    if (mounted) await _refresh();
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Scaffold(
      backgroundColor: kivilo.canvas,
      appBar: AppBar(title: Text(t.settingsTeam)),
      body: KiviloContent(
        child: RefreshIndicator(
          onRefresh: _refresh,
          child: StreamBuilder<AgencyIndex>(
            initialData: _loading.latest,
            stream: _loading.stream,
            builder: (context, snapshot) {
              if (!snapshot.hasData && !snapshot.hasError) {
                return const Center(child: CircularProgressIndicator());
              }
              final invitations =
                  snapshot.data?.invitations ?? <AgencyInvitation>[];
              final agencies = snapshot.data?.agencies ?? <AgencySummary>[];
              return ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: kiviloScreenPadding,
                children: [
                  Text(t.teamWorkTogether, style: text.headlineMedium),
                  const SizedBox(height: 8),
                  Text(
                    t.teamIntro,
                    style: text.bodyMedium?.copyWith(
                      color: kivilo.inkSecondary,
                    ),
                  ),
                  if (_error != null || snapshot.hasError) ...[
                    const SizedBox(height: 16),
                    KiviloNotice(
                      tone: KiviloTone.error,
                      child: Text(
                        _error ?? plainError(snapshot.error!),
                        style: TextStyle(color: kivilo.red),
                      ),
                    ),
                    const SizedBox(height: kiviloButtonGap),
                    OutlinedButton(
                      onPressed: _busy ? null : _refresh,
                      child: Text(t.tryAgain),
                    ),
                  ],
                  for (final invitation in invitations) ...[
                    const SizedBox(height: 20),
                    Card(
                      color: kivilo.surface,
                      child: Padding(
                        padding: const EdgeInsets.all(18),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text(
                              t.teamInvitationTo(invitation.agencyName),
                              style: text.titleMedium,
                            ),
                            const SizedBox(height: 4),
                            Text(
                              t.teamInvitationRole(
                                agencyRoleLabel(invitation.role),
                                shortDate(invitation.expiresAt),
                              ),
                              style: text.bodySmall?.copyWith(
                                color: kivilo.inkSecondary,
                                fontFeatures: const [
                                  FontFeature.tabularFigures(),
                                ],
                              ),
                            ),
                            const SizedBox(height: 8),
                            Text(
                              t.teamJoinDetail,
                              style: text.bodyMedium?.copyWith(
                                color: kivilo.inkSecondary,
                              ),
                            ),
                            const SizedBox(height: 14),
                            FilledButton(
                              onPressed: _busy
                                  ? null
                                  : () => _answer(invitation, true),
                              child: Text(t.teamJoin),
                            ),
                            const SizedBox(height: kiviloButtonGap),
                            OutlinedButton(
                              onPressed: _busy
                                  ? null
                                  : () => _answer(invitation, false),
                              child: Text(t.teamDecline),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                  if (agencies.isNotEmpty) ...[
                    const SizedBox(height: 20),
                    Card(
                      color: kivilo.surface,
                      clipBehavior: Clip.antiAlias,
                      child: Column(
                        children: [
                          for (var i = 0; i < agencies.length; i++) ...[
                            if (i > 0)
                              Divider(
                                height: 1,
                                indent: 72,
                                endIndent: 16,
                                color: kivilo.hairline,
                              ),
                            ListTile(
                              contentPadding: const EdgeInsets.symmetric(
                                horizontal: 16,
                                vertical: 8,
                              ),
                              leading: Container(
                                width: 40,
                                height: 40,
                                decoration: BoxDecoration(
                                  color: kivilo.roseBlush,
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Icon(
                                  Icons.person_outline,
                                  size: 20,
                                  color: kivilo.accent,
                                ),
                              ),
                              title: Text(agencies[i].name),
                              subtitle: Text(
                                '${agencyRoleLabel(agencies[i].role)}, ${agencies[i].memberCount} ${agencies[i].memberCount == 1 ? t.member : t.members}',
                                style: text.bodySmall?.copyWith(
                                  color: kivilo.inkSecondary,
                                  fontFeatures: const [
                                    FontFeature.tabularFigures(),
                                  ],
                                ),
                              ),
                              trailing: Icon(
                                Icons.chevron_right,
                                color: kivilo.inkSubtle,
                              ),
                              onTap: _busy
                                  ? null
                                  : widget.selectWorkspace
                                  ? () => Navigator.pop(context, agencies[i].id)
                                  : () => _open(agencies[i].id),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                  const SizedBox(height: 24),
                  FilledButton.icon(
                    onPressed: _busy ? null : _create,
                    icon: const Icon(Icons.add),
                    label: Text(t.teamCreate),
                  ),
                  const SizedBox(height: 16),
                  SizedBox(
                    height: 4,
                    child: _busy ? const LinearProgressIndicator() : null,
                  ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}

class TeamDetailScreen extends StatefulWidget {
  const TeamDetailScreen({super.key, required this.id, this.api});
  final String id;
  final Api? api;
  @override
  State<TeamDetailScreen> createState() => _TeamDetailScreenState();
}

class _TeamDetailScreenState extends State<TeamDetailScreen> {
  late final _api = widget.api ?? Api();
  late Loading<AgencyDetail> _loading = _api.load(
    () => _api.agency(widget.id),
    retainKey: 'agency:${widget.id}',
  );
  bool _busy = false;
  bool _leaving = false;
  String? _error;

  Future<void> _refresh() async {
    final next = _api.load(
      () => _api.agency(widget.id),
      savedFirst: false,
      retainKey: 'agency:${widget.id}',
    );
    setState(() {
      _loading = next;
    });
    await next.fresh;
  }

  Future<void> _change(Future<void> Function() operation) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await operation();
      if (mounted && !_leaving) await _refresh();
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _invite() async {
    final invitation = await showKiviloDrawer<(String, String)>(
      context: context,
      builder: (_) => const _InviteDrawer(),
    );
    if (invitation == null || !mounted) return;
    await _change(
      () => _api.inviteAgencyMember(widget.id, invitation.$1, invitation.$2),
    );
  }

  Future<void> _editBranding(AgencyDetail agency) async {
    if (_busy) return;
    if (!agency.canManage) {
      _locked(agency, t.editReportBranding);
      return;
    }
    setState(() => _error = null);
    try {
      // Names the register the responsible agent's number is on.
      final profile = await _api.me();
      if (!mounted) return;
      final saved = await showKiviloDrawer<AgentBranding>(
        context: context,
        builder: (_) => BrandingDrawer(
          api: _api,
          current: agency.branding,
          teamId: agency.id,
          teamName: agency.name,
          country: profile.country,
        ),
      );
      if (saved != null && mounted) await _refresh();
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    }
  }

  Future<void> _rename(AgencyDetail agency) async {
    if (!agency.canManage) {
      _locked(agency, t.teamRename);
      return;
    }
    final name = await _nameDrawer(
      context,
      title: t.teamRename,
      initial: agency.name,
    );
    if (name != null && mounted && name != agency.name) {
      await _change(() => _api.renameAgency(widget.id, name));
    }
  }

  /// An agent sees every team action; the ones they cannot take name who can.
  void _locked(AgencyDetail agency, String action, {bool ownersOnly = false}) =>
      showLockedAction(
        context,
        action: action,
        who: ownersOnly ? t.aTeamOwner : t.aTeamOwnerOrManager,
        askNames: [
          for (final member in agency.members)
            if (member.active &&
                (ownersOnly
                    ? member.role == 'OWNER'
                    : member.role == 'OWNER' || member.role == 'MANAGER'))
              member.name,
        ],
      );

  Future<void> _manage(AgencyDetail agency, AgencyMember member) async {
    final change = await showKiviloDrawer<Map<String, dynamic>>(
      context: context,
      builder: (_) => _MemberDrawer(agency: agency, member: member),
    );
    if (change == null || !mounted) return;
    await _change(() async {
      final accessRemoved = await _api.changeAgencyMember(
        widget.id,
        member.id,
        change,
      );
      if (accessRemoved && mounted) {
        _leaving = true;
        Navigator.of(context).pop();
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return PopScope<void>(
      canPop: !_busy,
      child: Scaffold(
        backgroundColor: kivilo.canvas,
        appBar: AppBar(title: Text(t.settingsTeam)),
        body: KiviloContent(
          child: RefreshIndicator(
            onRefresh: _refresh,
            child: StreamBuilder<AgencyDetail>(
              initialData: _loading.latest,
              stream: _loading.stream,
              builder: (context, snapshot) {
                final agency = snapshot.data;
                if (agency == null && !snapshot.hasError) {
                  return const KiviloListSkeleton(rows: 4);
                }
                return ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: kiviloScreenPadding,
                  children: [
                    if (agency != null) ...[
                      Text(agency.name, style: text.headlineMedium),
                      const SizedBox(height: 6),
                      Text(
                        t.teamRoleSummary(agencyRoleLabel(agency.role)),
                        style: text.bodyMedium?.copyWith(
                          color: kivilo.inkSecondary,
                        ),
                      ),
                    ],
                    if (_error != null || snapshot.hasError) ...[
                      const SizedBox(height: 16),
                      KiviloNotice(
                        tone: KiviloTone.error,
                        child: Text(
                          _error ?? plainError(snapshot.error!),
                          style: TextStyle(color: kivilo.red),
                        ),
                      ),
                      const SizedBox(height: kiviloButtonGap),
                      OutlinedButton(
                        onPressed: _busy ? null : _refresh,
                        child: Text(t.tryAgain),
                      ),
                    ],
                    if (agency != null) ...[
                      const SizedBox(height: 16),
                      KiviloSectionHeading(title: t.teamDetails),
                      const SizedBox(height: 8),
                      Card(
                        color: kivilo.surface,
                        clipBehavior: Clip.antiAlias,
                        child: ListTile(
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 6,
                          ),
                          title: Text(t.teamName),
                          subtitle: Text(agency.name),
                          trailing: TextButton(
                            key: const Key('edit-team-name'),
                            style: kiviloTertiaryStyle(context).copyWith(
                              minimumSize: const WidgetStatePropertyAll(
                                Size(0, 44),
                              ),
                              padding: const WidgetStatePropertyAll(
                                EdgeInsets.symmetric(
                                  horizontal: 12,
                                  vertical: 8,
                                ),
                              ),
                            ),
                            onPressed: _busy ? null : () => _rename(agency),
                            child: Text(t.edit),
                          ),
                          onTap: _busy ? null : () => _rename(agency),
                        ),
                      ),
                      const SizedBox(height: 20),
                      KiviloSectionHeading(
                        title: t.settingsBranding,
                        subtitle: t.theTeamIdentityShownOnItsReports,
                      ),
                      const SizedBox(height: 8),
                      Card(
                        color: kivilo.surface,
                        clipBehavior: Clip.antiAlias,
                        child: ListTile(
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 6,
                          ),
                          leading: Container(
                            width: 44,
                            height: 44,
                            padding: const EdgeInsets.all(4),
                            decoration: BoxDecoration(
                              color: kivilo.roseBlush,
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: agency.branding.logoUrl == null
                                ? Icon(
                                    Icons.store_rounded,
                                    color: kivilo.accent,
                                  )
                                : Image.network(
                                    agency.branding.logoUrl!,
                                    fit: BoxFit.contain,
                                    errorBuilder: (_, _, _) => Icon(
                                      Icons.store_rounded,
                                      color: kivilo.accent,
                                    ),
                                  ),
                          ),
                          title: Text(agency.name),
                          subtitle: Text(
                            agency.branding.agencyLicence == null
                                ? t.addAgencyLicenceAndLogo
                                : 'Licence ${agency.branding.agencyLicence}',
                          ),
                          trailing: Icon(
                            Icons.chevron_right,
                            color: kivilo.inkSubtle,
                          ),
                          onTap: _busy ? null : () => _editBranding(agency),
                        ),
                      ),
                      const SizedBox(height: 16),
                      FilledButton.icon(
                        onPressed: _busy
                            ? null
                            : agency.canManage
                            ? _invite
                            : () => _locked(agency, t.teamInviteMember),
                        icon: const Icon(Icons.add),
                        label: Text(t.teamInviteMember),
                      ),
                      const SizedBox(height: 22),
                      KiviloSectionHeading(title: t.teamMembersAndInvitations),
                      const SizedBox(height: 8),
                      if (agency.members.isNotEmpty)
                        Card(
                          color: kivilo.surface,
                          clipBehavior: Clip.antiAlias,
                          child: Column(
                            children: [
                              for (
                                var i = 0;
                                i < agency.members.length;
                                i++
                              ) ...[
                                if (i > 0)
                                  Divider(
                                    height: 1,
                                    indent: 16,
                                    endIndent: 16,
                                    color: kivilo.hairline,
                                  ),
                                _TeamMemberRow(
                                  member: agency.members[i],
                                  onTap:
                                      agency.members[i].status == 'REMOVED' ||
                                          _busy
                                      ? null
                                      : agency.canManage
                                      ? () =>
                                            _manage(agency, agency.members[i])
                                      : () => _locked(
                                          agency,
                                          'Manage ${agency.members[i].name}',
                                          ownersOnly:
                                              agency.members[i].role == 'OWNER',
                                        ),
                                ),
                              ],
                            ],
                          ),
                        ),
                      const SizedBox(height: kiviloSectionGap),
                      KiviloSectionHeading(title: t.propertyAssignments),
                      const SizedBox(height: kiviloHeadingGap),
                      if (agency.tenancies.isEmpty)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: Text(
                            t.teamNoProperties,
                            style: text.bodyMedium?.copyWith(
                              color: kivilo.inkSecondary,
                            ),
                          ),
                        )
                      else
                        Card(
                          color: kivilo.surface,
                          clipBehavior: Clip.antiAlias,
                          child: Column(
                            children: [
                              for (
                                var i = 0;
                                i < agency.tenancies.length;
                                i++
                              ) ...[
                                if (i > 0)
                                  Divider(
                                    height: 1,
                                    indent: 16,
                                    endIndent: 16,
                                    color: kivilo.hairline,
                                  ),
                                ListTile(
                                  contentPadding: const EdgeInsets.symmetric(
                                    horizontal: 16,
                                    vertical: 4,
                                  ),
                                  title: Text(
                                    agency.tenancies[i]['property'] as String,
                                  ),
                                  subtitle: Text(
                                    'Manage assignment, ${agency.tenancies[i]['leadAgentName']}',
                                  ),
                                  trailing: Icon(
                                    Icons.chevron_right,
                                    color: kivilo.inkSubtle,
                                  ),
                                  onTap: _busy
                                      ? null
                                      : () async {
                                          final tenancy = agency.tenancies[i];
                                          await Navigator.of(context).push<void>(
                                            MaterialPageRoute(
                                              builder: (_) =>
                                                  TenancyAccessScreen(
                                                    tenancyId:
                                                        tenancy['id'] as String,
                                                    property:
                                                        tenancy['property']
                                                            as String,
                                                    api: _api,
                                                  ),
                                            ),
                                          );
                                          if (mounted) await _refresh();
                                        },
                                ),
                              ],
                            ],
                          ),
                        ),
                      if (agency.activity.isNotEmpty) ...[
                        const SizedBox(height: kiviloSectionGap),
                        KiviloSectionHeading(title: t.teamRecentActivity),
                        const SizedBox(height: kiviloHeadingGap),
                        Card(
                          color: kivilo.surface,
                          clipBehavior: Clip.antiAlias,
                          child: Column(
                            children: [
                              for (
                                var i = 0;
                                i < agency.activity.length;
                                i++
                              ) ...[
                                if (i > 0)
                                  Divider(
                                    height: 1,
                                    indent: 16,
                                    endIndent: 16,
                                    color: kivilo.hairline,
                                  ),
                                ListTile(
                                  contentPadding: const EdgeInsets.symmetric(
                                    horizontal: 16,
                                    vertical: 4,
                                  ),
                                  title: Text(
                                    '${agency.activity[i]['actorName']}: ${_activityLabel(agency.activity[i]['action'] as String)}',
                                    style: text.titleSmall,
                                  ),
                                  subtitle: Text(
                                    [
                                      if (agency.activity[i]['subjectName'] !=
                                          null)
                                        agency.activity[i]['subjectName']
                                            as String,
                                      shortDate(
                                        agency.activity[i]['createdAt']
                                            as String,
                                      ),
                                    ].join(', '),
                                    style: text.bodySmall?.copyWith(
                                      color: kivilo.inkSecondary,
                                      fontFeatures: const [
                                        FontFeature.tabularFigures(),
                                      ],
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ],
                    ],
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: SizedBox(
                        height: 4,
                        child: _busy ? const LinearProgressIndicator() : null,
                      ),
                    ),
                  ],
                );
              },
            ),
          ),
        ),
      ),
    );
  }
}

class _TeamMemberRow extends StatelessWidget {
  const _TeamMemberRow({required this.member, required this.onTap});

  final AgencyMember member;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final (badgeLabel, badgeFg, badgeBg) = member.active
        ? (
            agencyRoleLabel(member.role),
            kivilo.inkSecondary,
            kivilo.surfaceRaised,
          )
        : member.status == 'INVITED'
        ? (t.teamInvitationPending, kivilo.amber, kivilo.amberSoft)
        : (t.teamMemberRemoved, kivilo.inkSubtle, kivilo.surfaceRaised);
    final metaLines = [
      if (member.email != null) member.email!,
      if (member.active)
        '${member.assignedTenancies} assigned ${member.assignedTenancies == 1 ? t.tenancy : t.tenancies}',
      if (!member.active)
        [
          agencyRoleLabel(member.role),
          if (member.expiresAt != null)
            t.teamExpires(shortDate(member.expiresAt!)),
        ].join(', '),
    ];
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      Text(
                        member.name,
                        style: text.titleMedium?.copyWith(color: kivilo.ink),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 3,
                        ),
                        decoration: BoxDecoration(
                          color: badgeBg,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          badgeLabel,
                          style: text.labelMedium?.copyWith(
                            color: badgeFg,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
                  ),
                  if (metaLines.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(
                      metaLines.join('\n'),
                      style: text.bodySmall?.copyWith(
                        color: kivilo.inkSecondary,
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                  ],
                ],
              ),
            ),
            if (member.status != 'REMOVED') ...[
              const SizedBox(width: 8),
              Icon(Icons.chevron_right, color: kivilo.inkSubtle, size: 20),
            ],
          ],
        ),
      ),
    );
  }
}

/// The server stores each event as an English phrase, or a code for property changes.
String _activityLabel(String action) => switch (action) {
  'Created team' => t.activityCreatedTeam,
  'Invited member' => t.activityInvitedMember,
  'Resent invitation' => t.activityResentInvitation,
  'Revoked invitation' => t.activityRevokedInvitation,
  'Removed member' => t.activityRemovedMember,
  'Renamed team' => t.activityRenamedTeam,
  'Joined team' => t.activityJoinedTeam,
  'Declined invitation' => t.activityDeclinedInvitation,
  'Reassigned departing member’s properties' => t.activityReassigned,
  'Changed property assignments' => t.activityChangedAssignments,
  'Added property to team' => t.activityAddedProperty,
  'Added property collaborator' => t.activityAddedCollaborator,
  'Removed property collaborator' => t.activityRemovedCollaborator,
  'PROPERTY_ARCHIVE' => t.activityPropertyArchive,
  'PROPERTY_UNARCHIVE' => t.activityPropertyUnarchive,
  'PROPERTY_TRASH' => t.activityPropertyTrash,
  'PROPERTY_RESTORE' => t.activityPropertyRestore,
  _ when action.startsWith('Changed role to ') => t.activityChangedRole(
    agencyRoleLabel(action.substring('Changed role to '.length).toUpperCase()),
  ),
  _ => action.toLowerCase().replaceAll('_', ' '),
};

Future<String?> _nameDrawer(
  BuildContext context, {
  required String title,
  required String initial,
}) => showKiviloDrawer<String>(
  context: context,
  builder: (_) => _TeamNameDrawer(title: title, initial: initial),
);

class _TeamNameDrawer extends StatefulWidget {
  const _TeamNameDrawer({required this.title, required this.initial});
  final String title;
  final String initial;
  @override
  State<_TeamNameDrawer> createState() => _TeamNameDrawerState();
}

class _TeamNameDrawerState extends State<_TeamNameDrawer> {
  late final _name = TextEditingController(text: widget.initial);
  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => KiviloDrawer(
    title: Text(widget.title),
    content: TextField(
      controller: _name,
      autofocus: true,
      maxLength: 100,
      textCapitalization: TextCapitalization.words,
      onChanged: (_) => setState(() {}),
      decoration: InputDecoration(labelText: t.teamName),
    ),
    actions: [
      TextButton(
        onPressed: () => Navigator.pop(context),
        child: Text(t.cancel),
      ),
      FilledButton(
        onPressed: _name.text.trim().isEmpty
            ? null
            : () => Navigator.pop(context, _name.text.trim()),
        child: Text(t.save),
      ),
    ],
  );
}

class _InviteDrawer extends StatefulWidget {
  const _InviteDrawer();
  @override
  State<_InviteDrawer> createState() => _InviteDrawerState();
}

class _InviteDrawerState extends State<_InviteDrawer> {
  final _email = TextEditingController();
  String _role = 'AGENT';
  @override
  void dispose() {
    _email.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => KiviloDrawer(
    title: Text(t.teamInviteColleague),
    content: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        TextField(
          controller: _email,
          keyboardType: TextInputType.emailAddress,
          textCapitalization: TextCapitalization.none,
          autocorrect: false,
          onChanged: (_) => setState(() {}),
          decoration: InputDecoration(labelText: t.teamEmailAddress),
        ),
        const SizedBox(height: 16),
        KiviloSegmentedControl<String>(
          value: _role,
          options: [
            KiviloSegmentOption(value: 'AGENT', label: t.agent),
            KiviloSegmentOption(value: 'MANAGER', label: t.roleManager),
          ],
          onChanged: (value) => setState(() => _role = value!),
        ),
        const SizedBox(height: 12),
        Text(
          _role == 'MANAGER' ? t.teamManagerDetail : t.teamAgentDetail,
          style: Theme.of(context).textTheme.bodyMedium?.copyWith(
            color: context.kivilo.inkSecondary,
          ),
        ),
      ],
    ),
    actions: [
      TextButton(
        onPressed: () => Navigator.pop(context),
        child: Text(t.cancel),
      ),
      FilledButton(
        onPressed: _email.text.trim().isEmpty
            ? null
            : () => Navigator.pop(context, (
                _email.text.trim().toLowerCase(),
                _role,
              )),
        child: Text(t.teamSendInvitation),
      ),
    ],
  );
}

class _MemberDrawer extends StatefulWidget {
  const _MemberDrawer({required this.agency, required this.member});
  final AgencyDetail agency;
  final AgencyMember member;
  @override
  State<_MemberDrawer> createState() => _MemberDrawerState();
}

class _MemberDrawerState extends State<_MemberDrawer> {
  late String _role = widget.member.role;
  String? _replacement;
  bool _removing = false;
  bool _revoking = false;
  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final member = widget.member;
    final canChange = widget.agency.role == 'OWNER' || member.role != 'OWNER';
    final dangerTonalStyle = OutlinedButton.styleFrom(
      backgroundColor: kivilo.redSoft,
      foregroundColor: kivilo.red,
      disabledBackgroundColor: kivilo.surfaceRaised,
      disabledForegroundColor: kivilo.inkSubtle,
      side: BorderSide.none,
    );
    return KiviloDrawer(
      title: Text(member.name),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (member.email != null)
            Text(
              member.email!,
              style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
            ),
          const SizedBox(height: 16),
          if (!member.active && _revoking) ...[
            Text(
              t.teamRevokeConfirm(
                member.email ?? member.name,
                widget.agency.name,
              ),
              style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
            ),
          ] else if (!member.active) ...[
            Text(
              t.teamInvitationNotAccepted,
              style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
            ),
            const SizedBox(height: 12),
            OutlinedButton(
              onPressed: canChange
                  ? () => Navigator.pop(context, <String, dynamic>{
                      'action': 'resend',
                    })
                  : null,
              child: Text(t.teamResendInvitation),
            ),
            const SizedBox(height: kiviloButtonGap),
            OutlinedButton(
              onPressed: canChange
                  ? () => setState(() => _revoking = true)
                  : null,
              style: dangerTonalStyle,
              child: Text(t.teamRevokeInvitation),
            ),
          ] else if (_removing) ...[
            Text(
              t.teamRemoveConfirm(member.name, widget.agency.name),
              style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
            ),
            if (member.assignedTenancies > 0) ...[
              const SizedBox(height: 16),
              Text(
                'Reassign ${member.assignedTenancies} ${member.assignedTenancies == 1 ? t.tenancy : t.tenancies} before removing this member.',
                style: text.bodyMedium?.copyWith(
                  color: kivilo.inkSecondary,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
              const SizedBox(height: 12),
              KiviloSelectField<String?>(
                label: t.teamNewResponsibleAgent,
                value: _replacement,
                options: [
                  KiviloSelectOption<String?>(
                    value: null,
                    label: t.teamChooseMember,
                  ),
                  for (final person in widget.agency.members.where(
                    (person) => person.active && person.id != member.id,
                  ))
                    KiviloSelectOption<String?>(
                      value: person.stakeholderId,
                      label: person.name,
                    ),
                ],
                onChanged: (value) => setState(() => _replacement = value),
              ),
            ],
          ] else ...[
            KiviloSegmentedControl<String>(
              value: _role,
              options: [
                for (final role in [
                  'AGENT',
                  'MANAGER',
                  if (widget.agency.role == 'OWNER' || member.role == 'OWNER')
                    'OWNER',
                ])
                  KiviloSegmentOption(
                    value: role,
                    label: agencyRoleLabel(role),
                  ),
              ],
              onChanged: canChange
                  ? (value) => setState(() => _role = value!)
                  : null,
            ),
            const SizedBox(height: 12),
            Text(
              t.teamRolesExplained,
              style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
            ),
            const SizedBox(height: 20),
            OutlinedButton(
              onPressed: canChange
                  ? () => setState(() => _removing = true)
                  : null,
              style: dangerTonalStyle,
              child: Text(t.teamRemoveMember),
            ),
          ],
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: Text(t.cancel),
        ),
        if (!member.active && _revoking)
          FilledButton(
            onPressed: () =>
                Navigator.pop(context, <String, dynamic>{'action': 'revoke'}),
            style: kiviloDangerFilled,
            child: Text(t.teamRevokeInvitation),
          ),
        if (member.active && _removing)
          FilledButton(
            onPressed: member.assignedTenancies > 0 && _replacement == null
                ? null
                : () => Navigator.pop(context, <String, dynamic>{
                    'action': 'remove',
                    'reassignToId': ?_replacement,
                  }),
            style: kiviloDangerFilled,
            child: Text(t.teamRemoveMember),
          ),
        if (member.active && !_removing)
          FilledButton(
            onPressed: canChange && _role != member.role
                ? () => Navigator.pop(context, <String, dynamic>{'role': _role})
                : null,
            child: Text(t.teamSaveRole),
          ),
      ],
    );
  }
}
