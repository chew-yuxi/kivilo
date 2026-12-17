import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../models/maintenance.dart';
import '../services/workspace.dart';
import 'kivilo_components.dart';
import 'kivilo_icons.dart';
import 'kivilo_theme.dart';
import 'workspace_picker.dart';

/// Slide-out account drawer housing profile details, workspace switching, and
/// secondary tools so Home stays focused on active work.
class KiviloAccountDrawer extends StatelessWidget {
  const KiviloAccountDrawer({
    super.key,
    required this.profile,
    required this.workspace,
    required this.dueDiligence,
    required this.verifyNeedsYou,
    required this.onWorkspaceChanged,
    required this.onSettings,
    this.onProfileBranding,
    required this.onTeams,
    required this.onClientChecks,
    required this.onNotifications,
    required this.onRepairs,
    required this.onServices,
    required this.onHelp,
  });

  final UserProfile? profile;
  final Workspace workspace;
  final bool dueDiligence;
  final int verifyNeedsYou;
  final ValueChanged<String> onWorkspaceChanged;
  final VoidCallback onSettings;
  final VoidCallback? onProfileBranding;
  final VoidCallback onTeams;
  final VoidCallback onClientChecks;
  final VoidCallback onNotifications;
  final VoidCallback onRepairs;
  final VoidCallback onServices;
  final VoidCallback onHelp;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final work = workspace.party == null;
    final rawName = profile?.name.trim() ?? '';
    final displayName = rawName.isEmpty ? t.settingsYourAccount : rawName;
    void closeDrawer() => Scaffold.maybeOf(context)?.closeDrawer();

    void navigate(VoidCallback action) {
      closeDrawer();
      action();
    }

    return Drawer(
      width: 296,
      backgroundColor: kivilo.canvas,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      shape: const RoundedRectangleBorder(),
      child: SafeArea(
        child: CustomScrollView(
          slivers: [
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
              sliver: SliverFillRemaining(
                hasScrollBody: false,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        KiviloMonogramAvatar(name: displayName, size: 48),
                        Semantics(
                          button: true,
                          label: t.close,
                          child: Tooltip(
                            message: t.close,
                            child: Material(
                              color: Colors.transparent,
                              child: InkWell(
                                onTap: closeDrawer,
                                borderRadius: BorderRadius.circular(99),
                                child: Container(
                                  width: 44,
                                  height: 44,
                                  decoration: BoxDecoration(
                                    color: kivilo.surface,
                                    shape: BoxShape.circle,
                                  ),
                                  child: Icon(
                                    Icons.close,
                                    size: 20,
                                    color: kivilo.ink,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    Text(
                      displayName,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(context).textTheme.headlineMedium,
                    ),
                    const SizedBox(height: 4),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: Semantics(
                        button: true,
                        child: InkWell(
                          onTap: () => navigate(onProfileBranding ?? onSettings),
                          borderRadius: BorderRadius.circular(8),
                          child: ConstrainedBox(
                            constraints: const BoxConstraints(minHeight: 44),
                            child: Align(
                              widthFactor: 1,
                              alignment: Alignment.centerLeft,
                              child: Text(
                                'Edit profile & branding',
                                style: Theme.of(
                                  context,
                                ).textTheme.labelLarge?.copyWith(
                                  color: kivilo.accent,
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                    if (workspace.showPicker) ...[
                      const SizedBox(height: 14),
                      Align(
                        alignment: Alignment.centerLeft,
                        child: WorkspacePill(
                          workspace: workspace,
                          onChanged: (value) {
                            closeDrawer();
                            onWorkspaceChanged(value);
                          },
                          onTeams: () => navigate(onTeams),
                        ),
                      ),
                    ],
                    const SizedBox(height: 20),
                    if (dueDiligence && work)
                      _DrawerNavItem(
                        icon: Icon(
                          Icons.verified_outlined,
                          size: 20,
                          color: kivilo.ink,
                        ),
                        label: 'Client checks',
                        badgeCount: verifyNeedsYou,
                        onTap: () => navigate(onClientChecks),
                      ),
                    if (work)
                      _DrawerNavItem(
                        icon: KiviloTeamIcon(size: 20, color: kivilo.ink),
                        label: 'Team',
                        badgeCount: workspace.index.invitations.length,
                        onTap: () => navigate(onTeams),
                      ),
                    _DrawerNavItem(
                      icon: Icon(
                        Icons.notifications_none_outlined,
                        size: 20,
                        color: kivilo.ink,
                      ),
                      label: t.notifications,
                      onTap: () => navigate(onNotifications),
                    ),
                    if (work)
                      _DrawerGroup(
                        icon: Icon(
                          Icons.home_repair_service_outlined,
                          size: 20,
                          color: kivilo.ink,
                        ),
                        label: t.drawerMaintenance,
                        children: [
                          _DrawerNavItem(
                            icon: Icon(
                              Icons.build_outlined,
                              size: 20,
                              color: kivilo.ink,
                            ),
                            label: t.repairs,
                            onTap: () => navigate(onRepairs),
                          ),
                          _DrawerNavItem(
                            icon: Icon(
                              Icons.phone_in_talk_outlined,
                              size: 20,
                              color: kivilo.ink,
                            ),
                            label: t.homeUrgentServices,
                            onTap: () => navigate(onServices),
                          ),
                        ],
                      ),
                    const Spacer(),
                    const SizedBox(height: 16),
                    _DrawerNavItem(
                      icon: KiviloSettingsIcon(
                        size: 20,
                        color: kivilo.inkSecondary,
                      ),
                      label: t.settingsAccount,
                      textColor: kivilo.inkSecondary,
                      onTap: () => navigate(onSettings),
                    ),
                    _DrawerNavItem(
                      icon: Icon(
                        Icons.info_outline,
                        size: 20,
                        color: kivilo.inkSecondary,
                      ),
                      label: 'Help & Support',
                      textColor: kivilo.inkSecondary,
                      onTap: () => navigate(onHelp),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _DrawerNavItem extends StatelessWidget {
  const _DrawerNavItem({
    required this.icon,
    required this.label,
    required this.onTap,
    this.badgeCount = 0,
    this.textColor,
    this.trailing,
  });

  final Widget icon;
  final String label;
  final VoidCallback onTap;
  final int badgeCount;
  final Color? textColor;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return Semantics(
      button: true,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(12),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 48),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 8),
              child: Row(
                children: [
                  SizedBox(width: 24, child: Center(child: icon)),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Text(
                      label,
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        color: textColor ?? kivilo.ink,
                      ),
                    ),
                  ),
                  if (badgeCount > 0)
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 7,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: kivilo.ctaBg,
                        borderRadius: BorderRadius.circular(99),
                      ),
                      child: Text(
                        '$badgeCount',
                        style: Theme.of(context).textTheme.labelMedium?.copyWith(
                          color: kivilo.ctaFg,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ?trailing,
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// A drawer row that opens to show related destinations beneath it, so a
/// short label like "Urgent services" is read in the context it belongs to.
class _DrawerGroup extends StatefulWidget {
  const _DrawerGroup({
    required this.icon,
    required this.label,
    required this.children,
  });

  final Widget icon;
  final String label;
  final List<Widget> children;

  @override
  State<_DrawerGroup> createState() => _DrawerGroupState();
}

class _DrawerGroupState extends State<_DrawerGroup> {
  bool _open = false;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          expanded: _open,
          child: _DrawerNavItem(
            icon: widget.icon,
            label: widget.label,
            onTap: () => setState(() => _open = !_open),
            trailing: AnimatedRotation(
              turns: _open ? 0.5 : 0,
              duration: const Duration(milliseconds: 200),
              child: Icon(
                Icons.expand_more,
                size: 22,
                color: kivilo.inkSecondary,
              ),
            ),
          ),
        ),
        AnimatedSize(
          duration: const Duration(milliseconds: 200),
          curve: Curves.easeOutCubic,
          alignment: Alignment.topCenter,
          child: _open
              ? Padding(
                  padding: const EdgeInsets.only(left: 38),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: widget.children,
                  ),
                )
              : const SizedBox(width: double.infinity),
        ),
      ],
    );
  }
}
