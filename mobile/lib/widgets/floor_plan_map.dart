import 'dart:async';
import 'dart:io';

import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../l10n/l10n.dart';
import '../models/floor_plan.dart';
import '../screens/billing_screen.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/capture_queue.dart';
import '../services/document_file.dart';
import '../services/lidar_scanner.dart';
import '../services/photo_cache.dart';
import '../services/play_billing.dart';
import '../services/store_billing.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_routes.dart';
import '../ui/kivilo_theme.dart';
import '../ui/kivilo_view_tabs.dart';
import '../ui/photo_gallery_viewer.dart';

class FloorPlanMapWidget extends StatefulWidget {
  const FloorPlanMapWidget({
    super.key,
    required this.propertyId,
    required this.floorPlans,
    required this.canEdit,
    this.api,
    this.billing,
    this.showActions = true,
    this.onFloorPlansChanged,
    this.lidarScanner,
    this.openUrl,
    this.compactEmpty = false,
  });

  final String propertyId;
  final List<PropertyFloorPlan> floorPlans;
  final bool canEdit;
  final Api? api;
  final StoreBilling? billing;
  final bool showActions;
  final Future<void> Function(List<PropertyFloorPlan> plans)?
  onFloorPlansChanged;
  final LidarScanner? lidarScanner;
  final Future<void> Function(Uri uri)? openUrl;
  final bool compactEmpty;

  @override
  State<FloorPlanMapWidget> createState() => _FloorPlanMapWidgetState();
}

class _FloorPlanMapWidgetState extends State<FloorPlanMapWidget> {
  late final _api = widget.api ?? Api();
  late final _lidar = widget.lidarScanner ?? const LidarScanner();
  late List<PropertyFloorPlan> _plans = List.of(widget.floorPlans);
  int _selectedLevel = 0;
  bool _lidarSupported = false;
  bool _busy = false;
  String? _error;
  bool _upgradeError = false;

  StoreBilling? get _billing =>
      widget.billing ?? AppleBilling.current ?? PlayBilling.current;

  Future<void> _openUpgrade() async {
    final billing = _billing;
    if (billing == null || !mounted) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => BillingScreen(api: _api, billing: billing),
      ),
    );
    if (mounted) {
      setState(() {
        _error = null;
        _upgradeError = false;
      });
    }
  }

  Widget _errorNotice() => KiviloNotice(
    tone: KiviloTone.error,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(_error!),
        if (_upgradeError && _billing != null) ...[
          const SizedBox(height: 12),
          FilledButton(
            onPressed: _busy ? null : _openUpgrade,
            child: const Text('Upgrade to Pro'),
          ),
        ],
      ],
    ),
  );

  @override
  void initState() {
    super.initState();
    unawaited(_checkLidar());
  }

  @override
  void didUpdateWidget(FloorPlanMapWidget oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.floorPlans != oldWidget.floorPlans) {
      _plans = List.of(widget.floorPlans);
      if (_selectedLevel >= _plans.length) _selectedLevel = 0;
    }
  }

  Future<void> _checkLidar() async {
    final supported = await _lidar.isSupported();
    if (mounted && supported != _lidarSupported) {
      setState(() => _lidarSupported = supported);
    }
  }

  PropertyFloorPlan? get _activePlan {
    if (_plans.isEmpty) return null;
    final index = _selectedLevel.clamp(0, _plans.length - 1);
    return _plans[index];
  }

  String _mimeForFileName(String name) {
    final lower = name.toLowerCase();
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    return 'image/jpeg';
  }

  Future<void> _uploadFromPicker() async {
    final labelController = TextEditingController(
      text: _plans.isEmpty
          ? t.floorPlanDefaultLabel
          : 'Level ${_plans.length + 1}',
    );
    final choice = await showKiviloDrawer<({String source, String label})>(
      context: context,
      builder: (drawerContext) => KiviloDrawer(
        title: Text(t.uploadLayout),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextField(
              controller: labelController,
              maxLength: 80,
              decoration: InputDecoration(labelText: t.levelNameLabel),
            ),
            const SizedBox(height: kiviloButtonGap),
            FilledButton.icon(
              onPressed: () => Navigator.pop(drawerContext, (
                source: 'file',
                label: labelController.text.trim(),
              )),
              icon: const Icon(Icons.description_outlined),
              label: Text(t.uploadPdfOrImage),
            ),
            const SizedBox(height: kiviloButtonGap),
            OutlinedButton.icon(
              onPressed: () => Navigator.pop(drawerContext, (
                source: 'gallery',
                label: labelController.text.trim(),
              )),
              icon: const Icon(Icons.add_photo_alternate_outlined),
              label: Text(t.choosePhoto),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(drawerContext),
            child: Text(t.cancel),
          ),
        ],
      ),
    );
    await Future<void>.delayed(const Duration(milliseconds: 300));
    labelController.dispose();
    if (choice == null || !mounted) return;

    setState(() {
      _busy = true;
      _error = null;
      _upgradeError = false;
    });
    try {
      XFile? picked;
      if (choice.source == 'file') {
        picked = await openFile(
          acceptedTypeGroups: const [
            XTypeGroup(
              label: 'Floor plans',
              extensions: ['pdf', 'jpg', 'jpeg', 'png', 'webp'],
              uniformTypeIdentifiers: [
                'com.adobe.pdf',
                'public.jpeg',
                'public.png',
                'org.webmproject.webp',
              ],
            ),
          ],
        );
      } else {
        picked = await ImagePicker().pickImage(
          source: ImageSource.gallery,
          imageQuality: 90,
        );
      }
      if (picked == null || !mounted) return;
      final bytes = await picked.readAsBytes();
      final mimeType = _mimeForFileName(picked.name);
      final label = choice.label.isEmpty ? t.floorPlanDefaultLabel : choice.label;
      final updated = await _api.uploadFloorPlanBytes(
        widget.propertyId,
        clientId: newCaptureId(),
        label: label,
        mimeType: mimeType,
        bytes: bytes,
      );
      if (!mounted) return;
      setState(() {
        _plans = updated;
        _selectedLevel = (updated.length - 1).clamp(0, updated.length);
      });
      await widget.onFloorPlansChanged?.call(updated);
    } catch (failure) {
      if (mounted) {
        setState(() {
          _error = plainError(failure);
          _upgradeError =
              isPlanLimitError(failure) || isQuotaUpgradeError(failure);
        });
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _scanWithLidar() async {
    setState(() {
      _busy = true;
      _error = null;
      _upgradeError = false;
    });
    try {
      final result = await _lidar.scanRoom();
      if (result == null || !mounted) return;
      final bytes = await File(result.imagePath).readAsBytes();
      final updated = await _api.uploadFloorPlanBytes(
        widget.propertyId,
        clientId: newCaptureId(),
        label: result.label,
        mimeType: 'image/png',
        bytes: bytes,
        source: 'LIDAR',
        areaSqm: result.areaSqm,
        pins: result.pins.map((pin) => pin.toJson()).toList(),
      );
      if (!mounted) return;
      setState(() {
        _plans = updated;
        _selectedLevel = (updated.length - 1).clamp(0, updated.length);
      });
      await widget.onFloorPlansChanged?.call(updated);
    } catch (failure) {
      if (mounted) {
        setState(() {
          _error = plainError(failure);
          _upgradeError =
              isPlanLimitError(failure) || isQuotaUpgradeError(failure);
        });
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _deleteActivePlan() async {
    final plan = _activePlan;
    if (plan == null) return;
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (drawerContext) => KiviloDrawer(
        title: Text(t.deleteFloorPlan),
        content: Text(t.deleteFloorPlanConfirm),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(drawerContext, false),
            child: Text(t.cancel),
          ),
          FilledButton(
            style: kiviloDangerFilled,
            onPressed: () => Navigator.pop(drawerContext, true),
            child: Text(t.deleteFloorPlan),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final updated = await _api.deleteFloorPlan(widget.propertyId, plan.id);
      if (!mounted) return;
      setState(() {
        _plans = updated;
        _selectedLevel = 0;
      });
      await widget.onFloorPlansChanged?.call(updated);
    } catch (failure) {
      if (mounted) setState(() => _error = plainError(failure));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _openFullScreenImage(PropertyFloorPlan plan) {
    if (plan.isPdf) return;
    if (plan.memoryBytes != null) {
      Navigator.of(context).push<void>(
        kiviloMediaRoute(
          (_) => Scaffold(
            backgroundColor: Colors.black,
            appBar: AppBar(
              backgroundColor: Colors.black,
              foregroundColor: Colors.white,
              surfaceTintColor: Colors.transparent,
              title: Text(plan.label),
            ),
            body: Center(
              child: InteractiveViewer(
                minScale: 1.0,
                maxScale: 5.0,
                child: Image.memory(plan.memoryBytes!, fit: BoxFit.contain),
              ),
            ),
          ),
        ),
      );
      return;
    }
    Navigator.of(context).push<void>(
      kiviloMediaRoute(
        (_) => PhotoGalleryViewer(
          photos: [
            GalleryPhoto(
              url: plan.url,
              posterUrl: plan.posterUrl,
              title: plan.label,
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _openPdf(PropertyFloorPlan plan) async {
    final uri = Uri.parse(plan.url);
    if (widget.openUrl != null) {
      await widget.openUrl!(uri);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await DocumentFile().open(
        context,
        url: plan.url,
        fileName: '${plan.label}.pdf',
        mimeType: 'application/pdf',
      );
    } catch (failure) {
      if (mounted) setState(() => _error = plainError(failure));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final plan = _activePlan;
    if (plan == null) {
      if (!widget.canEdit) return const SizedBox.shrink();
      if (widget.compactEmpty) {
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(
              height: 4,
              child: _busy ? const LinearProgressIndicator() : null,
            ),
            const SizedBox(height: kiviloButtonGap),
            if (_error != null) ...[
              _errorNotice(),
              const SizedBox(height: kiviloButtonGap),
            ],
            OutlinedButton.icon(
              onPressed: _busy ? null : _uploadFromPicker,
              icon: const Icon(Icons.home_outlined),
              label: Text(t.addFloorPlan),
            ),
            if (_lidarSupported) ...[
              const SizedBox(height: kiviloButtonGap),
              OutlinedButton.icon(
                onPressed: _busy ? null : _scanWithLidar,
                icon: const Icon(Icons.camera_alt_outlined),
                label: Text(t.scanRoomWithLidar),
              ),
            ],
          ],
        );
      }
      return Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                t.noFloorPlanBody,
                style: Theme.of(context).textTheme.bodyMedium,
              ),
              const SizedBox(height: 8),
              SizedBox(
                height: 4,
                child: _busy ? const LinearProgressIndicator() : null,
              ),
              if (_error != null) ...[
                const SizedBox(height: kiviloButtonGap),
                _errorNotice(),
              ],
              const SizedBox(height: 8),
              OutlinedButton.icon(
                onPressed: _busy ? null : _uploadFromPicker,
                icon: const Icon(Icons.add_photo_alternate_outlined),
                label: Text(t.uploadLayout),
              ),
              if (_lidarSupported) ...[
                const SizedBox(height: kiviloButtonGap),
                OutlinedButton.icon(
                  onPressed: _busy ? null : _scanWithLidar,
                  icon: const Icon(Icons.camera_alt_outlined),
                  label: Text(t.scanRoomWithLidar),
                ),
              ],
            ],
          ),
        ),
      );
    }

    return Card(
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              plan.areaSqm != null
                  ? '${plan.label}, ${plan.areaSqm!.round()} sqm'
                  : plan.label,
              style: Theme.of(context).textTheme.titleMedium,
            ),
            if (plan.isLidar)
              Text(
                t.lidarScanLabel,
                style: Theme.of(context).textTheme.bodySmall,
              ),
            const SizedBox(height: 8),
            SizedBox(
              height: 4,
              child: _busy ? const LinearProgressIndicator() : null,
            ),
            if (_plans.length > 1) ...[
              const SizedBox(height: 8),
              KiviloViewTabs(
                labels: [for (final item in _plans) item.label],
                selected: _selectedLevel.clamp(0, _plans.length - 1),
                onChanged: (index) => setState(() => _selectedLevel = index),
              ),
            ],
            const SizedBox(height: 12),
            if (plan.isPdf)
              Container(
                decoration: BoxDecoration(
                  color: context.kivilo.surfaceRaised,
                  border: Border.all(color: context.kivilo.hairline),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 18,
                  ),
                  child: _buildPlanSurface(plan),
                ),
              )
            else
              ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: Container(
                  decoration: BoxDecoration(
                    color: context.kivilo.surfaceRaised,
                    border: Border.all(color: context.kivilo.hairline),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Stack(
                    children: [
                      AspectRatio(
                        aspectRatio: plan.aspectRatio.clamp(0.65, 1.8),
                        child: InteractiveViewer(
                          minScale: 1.0,
                          maxScale: 4.0,
                          child: Center(
                            child: AspectRatio(
                              aspectRatio: plan.aspectRatio.clamp(0.1, 10.0),
                              child: _buildPlanSurface(plan),
                            ),
                          ),
                        ),
                      ),
                      Positioned(
                        bottom: 8,
                        right: 8,
                        child: Material(
                          color: Colors.black.withValues(alpha: 0.58),
                          shape: const CircleBorder(),
                          child: IconButton(
                            tooltip: plan.label,
                            constraints: const BoxConstraints.tightFor(
                              width: 34,
                              height: 34,
                            ),
                            padding: EdgeInsets.zero,
                            onPressed: () => _openFullScreenImage(plan),
                            icon: const Icon(
                              Icons.open_in_full,
                              size: 16,
                              color: Colors.white,
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            if (_error != null) ...[
              const SizedBox(height: kiviloButtonGap),
              _errorNotice(),
            ],
            if (widget.canEdit && widget.showActions) ...[
              const SizedBox(height: kiviloButtonGap),
              OutlinedButton.icon(
                onPressed: _busy ? null : _uploadFromPicker,
                icon: const Icon(Icons.add_photo_alternate_outlined),
                label: Text(t.uploadLayout),
              ),
              if (_lidarSupported) ...[
                const SizedBox(height: kiviloButtonGap),
                OutlinedButton.icon(
                  onPressed: _busy ? null : _scanWithLidar,
                  icon: const Icon(Icons.camera_alt_outlined),
                  label: Text(t.scanRoomWithLidar),
                ),
              ],
              const SizedBox(height: kiviloButtonGap),
              OutlinedButton.icon(
                style: kiviloDangerOutlinedStyle(context),
                onPressed: _busy ? null : _deleteActivePlan,
                icon: const Icon(Icons.delete_outline),
                label: Text(t.deleteFloorPlan),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildPlanSurface(PropertyFloorPlan plan) {
    final kivilo = context.kivilo;
    Widget brokenPlaceholder() => Center(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              Icons.broken_image_outlined,
              size: 36,
              color: kivilo.inkSubtle,
            ),
            const SizedBox(height: 8),
            Text(
              t.floorPlanImageFailed,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
        ),
      ),
    );
    if (plan.memoryBytes != null) {
      return Image.memory(
        plan.memoryBytes!,
        fit: BoxFit.contain,
        errorBuilder: (_, _, _) => brokenPlaceholder(),
      );
    }
    if (plan.isPdf) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                Icons.description_outlined,
                size: 36,
                color: kivilo.inkSubtle,
              ),
              const SizedBox(height: 12),
              TextButton.icon(
                style: kiviloTertiaryStyle(context),
                onPressed: () => _openPdf(plan),
                icon: const Icon(Icons.open_in_new, size: 18),
                label: Text(t.openFloorPlanPdf),
              ),
            ],
          ),
        ),
      );
    }
    return Image(
      image: StoredNetworkImage(plan.posterUrl ?? plan.url),
      fit: BoxFit.contain,
      errorBuilder: (_, _, _) => brokenPlaceholder(),
    );
  }
}
