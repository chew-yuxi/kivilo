import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/workspace.dart';
import 'kivilo_components.dart';
import 'kivilo_theme.dart';

/// Not a workspace: choosing it opens team setup and leaves the selection as it was.
const _addTeam = '__add_team__';

/// Shared options shown in both the full-width field and the compact top pill.
List<KiviloSelectOption<String>> workspacePickerOptions(Workspace workspace) {
  final invitations = workspace.index.invitations.length;
  final contexts = workspace.contexts;
  final homes = contexts.landlord || contexts.tenant;
  final work = homes && workspace.hasWork ? t.myWork : null;
  return [
    if (workspace.hasWork) ...[
      KiviloSelectOption(
        value: 'all',
        label: t.allMyWork,
        description: t.workAllTeamsDetail,
        group: work,
      ),
      KiviloSelectOption(
        value: 'personal',
        label: t.workNoTeam,
        description: t.workNoTeamDetail,
        group: work,
      ),
      for (final agency in workspace.index.agencies)
        KiviloSelectOption(
          value: agency.id,
          label: agency.name,
          group: work,
        ),
      KiviloSelectOption(
        value: _addTeam,
        label: invitations > 0
            ? t.workspaceInvitations(invitations)
            : t.workspaceAddTeam,
        icon: Icons.add,
        action: true,
        group: work,
      ),
    ],
    if (contexts.landlord)
      KiviloSelectOption(
        value: 'landlord',
        label: t.homesIOwn,
        description: t.whereYouAreTheLandlord,
        group: t.yourHomesGroup,
      ),
    if (contexts.tenant)
      KiviloSelectOption(
        value: 'tenant',
        label: t.homesIRent,
        description: t.whereYouAreTheTenant,
        group: t.yourHomesGroup,
      ),
  ];
}

String _sheetTitle(Workspace workspace) {
  final homes = workspace.contexts.landlord || workspace.contexts.tenant;
  return homes ? t.chooseWhatToShow : t.workspaceChoose;
}

String workspacePillLabel(Workspace workspace) {
  final agency = workspace.agency;
  if (agency != null) return agency.name;
  return switch (workspace.value) {
    'personal' => t.workspacePersonal,
    'landlord' => t.homesIOwn,
    'tenant' => t.homesIRent,
    _ => t.allMyWork,
  };
}

/// One picker for every context the account holds: its work, by team, and the homes
/// it owns or rents. Choosing a context is a view, never a role or a permission.
class WorkspacePicker extends StatelessWidget {
  const WorkspacePicker({
    super.key,
    required this.workspace,
    required this.onChanged,
    required this.onTeams,
  });
  final Workspace workspace;
  final ValueChanged<String> onChanged;
  final VoidCallback onTeams;

  @override
  Widget build(BuildContext context) {
    final homes = workspace.contexts.landlord || workspace.contexts.tenant;
    return KiviloSelectField<String>(
      label: homes ? t.showing : t.settingsWorkspace,
      sheetTitle: _sheetTitle(workspace),
      value: workspace.value,
      options: workspacePickerOptions(workspace),
      onChanged: (value) => value == _addTeam ? onTeams() : onChanged(value),
    );
  }
}

/// Compact top-bar workspace switcher pill inspired by Phantom's header switcher.
class WorkspacePill extends StatelessWidget {
  const WorkspacePill({
    super.key,
    required this.workspace,
    required this.onChanged,
    required this.onTeams,
  });

  final Workspace workspace;
  final ValueChanged<String> onChanged;
  final VoidCallback onTeams;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final label = workspacePillLabel(workspace);
    final hasInvites = workspace.index.invitations.isNotEmpty;
    final homes = workspace.contexts.landlord || workspace.contexts.tenant;
    return Semantics(
      button: true,
      label: homes ? t.showing : t.settingsWorkspace,
      value: label,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: () => showKiviloSelectSheet<String>(
            context: context,
            title: _sheetTitle(workspace),
            value: workspace.value,
            options: workspacePickerOptions(workspace),
            onSelected: (value) =>
                value == _addTeam ? onTeams() : onChanged(value),
          ),
          borderRadius: BorderRadius.circular(99),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 44),
            child: Center(
              widthFactor: 1,
              child: Ink(
                decoration: BoxDecoration(
                  color: kivilo.surface,
                  borderRadius: BorderRadius.circular(99),
                ),
                padding: const EdgeInsets.fromLTRB(8, 7, 11, 7),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const KiviloMark(size: 22),
                    const SizedBox(width: 8),
                    Flexible(
                      child: Text(
                        label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: kivilo.ink,
                          fontSize: 14,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    if (hasInvites) ...[
                      const SizedBox(width: 6),
                      Container(
                        width: 7,
                        height: 7,
                        decoration: BoxDecoration(
                          color: kivilo.accent,
                          shape: BoxShape.circle,
                        ),
                      ),
                    ],
                    const SizedBox(width: 2),
                    Icon(
                      Icons.keyboard_arrow_down_rounded,
                      size: 18,
                      color: kivilo.inkSecondary,
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
