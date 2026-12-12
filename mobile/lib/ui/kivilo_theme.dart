import 'dart:io';

import 'package:flutter/cupertino.dart' show CupertinoPageTransitionsBuilder;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';

class KiviloColors {
  KiviloColors._();

  static const pink = Color(0xFFEC4899);
  static const actionPink = Color(0xFFDB2777);
  static const pinkDark = Color(0xFFBE185D);
  static const pinkSoft = Color(0xFFFDF2F8);
  static const roseBlush = Color(0xFFFDE8F1);
  static const darkRose = Color(0xFFF59BC0);
  static const ink = Color(0xFF111114);
  static const body = Color(0xFF374151);
  static const muted = Color(0xFF6B7280);
  static const subtle = Color(0xFF9CA3AF);
  static const border = Color(0xFFE5E7EB);
  static const canvas = Color(0xFFF9FAFB);
  static const surfaceLight = Color(0xFFF5F5F7);
  static const green = Color(0xFF047857);
  static const greenSoft = Color(0xFFECFDF5);
  static const amber = Color(0xFF92400E);
  static const amberSoft = Color(0xFFFFFBEB);
  static const red = Color(0xFFB91C1C);
  static const redSoft = Color(0xFFFEF2F2);
  static const greenBorder = Color(0xFFA7F3D0);
  static const amberBorder = Color(0xFFFDE68A);
  static const redBorder = Color(0xFFFECACA);
  static const pinkBorder = Color(0xFFFBCFE8);
  static const field = Color(0xFFD1D5DB);
  static const choiceTrack = Color(0xFFF0F1F3);
  static const disabled = Color(0xFFF3F4F6);
}

/// Appearance preference stored on the device, defaulting to System.
class AppAppearance {
  AppAppearance._();

  static final choice = ValueNotifier<ThemeMode>(ThemeMode.system);
  static final needsOnboarding = ValueNotifier<bool>(false);

  static Future<File> _file() async =>
      File('${(await getApplicationSupportDirectory()).path}/appearance');

  static void preview(ThemeMode mode) {
    choice.value = mode;
  }

  static Future<void> load() async {
    try {
      final file = await _file();
      final saved = await file.exists() ? (await file.readAsString()).trim() : '';
      switch (saved) {
        case 'dark':
          choice.value = ThemeMode.dark;
          needsOnboarding.value = false;
        case 'light':
          choice.value = ThemeMode.light;
          needsOnboarding.value = false;
        case 'system':
          choice.value = ThemeMode.system;
          needsOnboarding.value = false;
        default:
          choice.value = ThemeMode.system;
          needsOnboarding.value = false;
      }
    } catch (_) {
      choice.value = ThemeMode.system;
      needsOnboarding.value = false;
    }
  }

  static Future<void> select(ThemeMode mode) async {
    choice.value = mode;
    needsOnboarding.value = false;
    try {
      final file = await _file();
      await file.writeAsString(mode.name);
    } catch (_) {
      // Bare widget tests run without platform storage plugins.
    }
  }

  static String label(ThemeMode mode) => switch (mode) {
    ThemeMode.light => 'Light',
    ThemeMode.dark => 'Dark',
    ThemeMode.system => 'System',
  };
}

/// Adaptive surface, text, pill, and accent tokens for Light and OLED Dark modes.
class KiviloPalette extends ThemeExtension<KiviloPalette> {
  const KiviloPalette({
    required this.canvas,
    required this.surface,
    required this.surfaceRaised,
    required this.hairline,
    required this.ink,
    required this.inkSecondary,
    required this.inkSubtle,
    required this.pillActiveBg,
    required this.pillActiveFg,
    required this.pillIdleBg,
    required this.pillIdleFg,
    required this.ctaBg,
    required this.ctaFg,
    required this.accent,
    required this.roseBlush,
    required this.green,
    required this.greenSoft,
    required this.red,
    required this.redSoft,
    required this.amber,
    required this.amberSoft,
    required this.scrim,
  });

  final Color canvas;
  final Color surface;
  final Color surfaceRaised;
  final Color hairline;
  final Color ink;
  final Color inkSecondary;
  final Color inkSubtle;
  final Color pillActiveBg;
  final Color pillActiveFg;
  final Color pillIdleBg;
  final Color pillIdleFg;
  final Color ctaBg;
  final Color ctaFg;
  final Color accent;
  final Color roseBlush;
  final Color green;
  final Color greenSoft;
  final Color red;
  final Color redSoft;
  final Color amber;
  final Color amberSoft;
  final Color scrim;

  static const light = KiviloPalette(
    canvas: Color(0xFFFFFFFF),
    surface: Color(0xFFF5F5F7),
    surfaceRaised: Color(0xFFFFFFFF),
    hairline: Color(0xFFE8E8EC),
    ink: Color(0xFF111114),
    inkSecondary: Color(0xFF6E6E77),
    inkSubtle: Color(0xFF8E8E98),
    pillActiveBg: Color(0xFF111114),
    pillActiveFg: Color(0xFFFFFFFF),
    pillIdleBg: Color(0xFFF5F5F7),
    pillIdleFg: Color(0xFF52525B),
    ctaBg: KiviloColors.actionPink,
    ctaFg: Color(0xFFFFFFFF),
    accent: KiviloColors.pinkDark,
    roseBlush: KiviloColors.roseBlush,
    green: Color(0xFF15803D),
    greenSoft: Color(0xFFECFDF3),
    red: Color(0xFFDC2626),
    redSoft: Color(0xFFFEF2F2),
    amber: KiviloColors.amber,
    amberSoft: KiviloColors.amberSoft,
    scrim: Color(0xEBFFFFFF),
  );

  static const dark = KiviloPalette(
    canvas: Color(0xFF000000),
    surface: Color(0xFF141416),
    surfaceRaised: Color(0xFF1C1C1F),
    hairline: Color(0xFF222226),
    ink: Color(0xFFFFFFFF),
    inkSecondary: Color(0xFF8E8E93),
    inkSubtle: Color(0xFF6E6E77),
    pillActiveBg: KiviloColors.darkRose,
    pillActiveFg: Color(0xFF000000),
    pillIdleBg: Color(0xFF141416),
    pillIdleFg: Color(0xFFA1A1AA),
    ctaBg: KiviloColors.darkRose,
    ctaFg: Color(0xFF000000),
    accent: KiviloColors.darkRose,
    roseBlush: Color(0xFF2B1822),
    green: Color(0xFF2AD860),
    greenSoft: Color(0x242AD860),
    red: Color(0xFFF43F5E),
    redSoft: Color(0x24F43F5E),
    amber: Color(0xFFE5A93C),
    amberSoft: Color(0x20E5A93C),
    scrim: Color(0xE0000000),
  );

  @override
  KiviloPalette copyWith({
    Color? canvas,
    Color? surface,
    Color? surfaceRaised,
    Color? hairline,
    Color? ink,
    Color? inkSecondary,
    Color? inkSubtle,
    Color? pillActiveBg,
    Color? pillActiveFg,
    Color? pillIdleBg,
    Color? pillIdleFg,
    Color? ctaBg,
    Color? ctaFg,
    Color? accent,
    Color? roseBlush,
    Color? green,
    Color? greenSoft,
    Color? red,
    Color? redSoft,
    Color? amber,
    Color? amberSoft,
    Color? scrim,
  }) => KiviloPalette(
    canvas: canvas ?? this.canvas,
    surface: surface ?? this.surface,
    surfaceRaised: surfaceRaised ?? this.surfaceRaised,
    hairline: hairline ?? this.hairline,
    ink: ink ?? this.ink,
    inkSecondary: inkSecondary ?? this.inkSecondary,
    inkSubtle: inkSubtle ?? this.inkSubtle,
    pillActiveBg: pillActiveBg ?? this.pillActiveBg,
    pillActiveFg: pillActiveFg ?? this.pillActiveFg,
    pillIdleBg: pillIdleBg ?? this.pillIdleBg,
    pillIdleFg: pillIdleFg ?? this.pillIdleFg,
    ctaBg: ctaBg ?? this.ctaBg,
    ctaFg: ctaFg ?? this.ctaFg,
    accent: accent ?? this.accent,
    roseBlush: roseBlush ?? this.roseBlush,
    green: green ?? this.green,
    greenSoft: greenSoft ?? this.greenSoft,
    red: red ?? this.red,
    redSoft: redSoft ?? this.redSoft,
    amber: amber ?? this.amber,
    amberSoft: amberSoft ?? this.amberSoft,
    scrim: scrim ?? this.scrim,
  );

  @override
  KiviloPalette lerp(covariant ThemeExtension<KiviloPalette>? other, double t) {
    if (other is! KiviloPalette) return this;
    return KiviloPalette(
      canvas: Color.lerp(canvas, other.canvas, t)!,
      surface: Color.lerp(surface, other.surface, t)!,
      surfaceRaised: Color.lerp(surfaceRaised, other.surfaceRaised, t)!,
      hairline: Color.lerp(hairline, other.hairline, t)!,
      ink: Color.lerp(ink, other.ink, t)!,
      inkSecondary: Color.lerp(inkSecondary, other.inkSecondary, t)!,
      inkSubtle: Color.lerp(inkSubtle, other.inkSubtle, t)!,
      pillActiveBg: Color.lerp(pillActiveBg, other.pillActiveBg, t)!,
      pillActiveFg: Color.lerp(pillActiveFg, other.pillActiveFg, t)!,
      pillIdleBg: Color.lerp(pillIdleBg, other.pillIdleBg, t)!,
      pillIdleFg: Color.lerp(pillIdleFg, other.pillIdleFg, t)!,
      ctaBg: Color.lerp(ctaBg, other.ctaBg, t)!,
      ctaFg: Color.lerp(ctaFg, other.ctaFg, t)!,
      accent: Color.lerp(accent, other.accent, t)!,
      roseBlush: Color.lerp(roseBlush, other.roseBlush, t)!,
      green: Color.lerp(green, other.green, t)!,
      greenSoft: Color.lerp(greenSoft, other.greenSoft, t)!,
      red: Color.lerp(red, other.red, t)!,
      redSoft: Color.lerp(redSoft, other.redSoft, t)!,
      amber: Color.lerp(amber, other.amber, t)!,
      amberSoft: Color.lerp(amberSoft, other.amberSoft, t)!,
      scrim: Color.lerp(scrim, other.scrim, t)!,
    );
  }
}

extension KiviloThemeContext on BuildContext {
  KiviloPalette get kivilo =>
      Theme.of(this).extension<KiviloPalette>() ?? KiviloPalette.light;
}

/// Press feedback for segmented form choices.
class KiviloTapFeedback extends StatelessWidget {
  const KiviloTapFeedback({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    final ink = context.kivilo.ink.withValues(alpha: 0.14);
    return Theme(
      data: Theme.of(context).copyWith(
        splashFactory: reduceMotion
            ? NoSplash.splashFactory
            : InkSplash.splashFactory,
        splashColor: ink,
        highlightColor: reduceMotion ? ink : Colors.transparent,
      ),
      child: child,
    );
  }
}

/// The app has four kinds of button and no others:
/// - primary: `FilledButton`, stadium pill, the one main action on a screen;
/// - secondary: `OutlinedButton` or `TextButton`, soft rose stadium pill;
/// - tertiary: `kiviloTertiaryStyle(context)`, theme accent with no fill, only for low-stakes actions;
/// - danger: `kiviloDangerOutlinedStyle(context)` on a page, `kiviloDangerFilled` to confirm.
const _buttonShape = StadiumBorder();
const _buttonText = TextStyle(fontSize: 15, fontWeight: FontWeight.w600);

final kiviloDangerFilled = FilledButton.styleFrom(
  backgroundColor: KiviloColors.red,
  foregroundColor: Colors.white,
);

/// Theme-adaptive tertiary link button (high-contrast accent in both Light and OLED Dark).
ButtonStyle kiviloTertiaryStyle(BuildContext context) => TextButton.styleFrom(
  backgroundColor: Colors.transparent,
  foregroundColor: context.kivilo.accent,
);

/// Theme-adaptive danger outlined button (legible rose-red in Dark, crimson in Light).
ButtonStyle kiviloDangerOutlinedStyle(BuildContext context) {
  final red = context.kivilo.red;
  return OutlinedButton.styleFrom(
    backgroundColor: Colors.transparent,
    foregroundColor: red,
    side: BorderSide(color: red),
  );
}

const _pageTransitionsTheme = PageTransitionsTheme(
  builders: {
    TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
    TargetPlatform.macOS: CupertinoPageTransitionsBuilder(),
    TargetPlatform.android: FadeForwardsPageTransitionsBuilder(),
  },
);

ThemeData buildKiviloTheme() {
  const palette = KiviloPalette.light;
  final colors = ColorScheme.fromSeed(
    seedColor: KiviloColors.pink,
    primary: KiviloColors.actionPink,
    onPrimary: Colors.white,
    surface: palette.canvas,
    onSurface: palette.ink,
    surfaceTint: Colors.transparent,
    surfaceContainerLowest: palette.canvas,
    surfaceContainerLow: palette.surface,
    surfaceContainer: palette.surface,
    surfaceContainerHigh: const Color(0xFFEFEFF3),
    surfaceContainerHighest: const Color(0xFFEFEFF3),
    error: KiviloColors.red,
  );

  return ThemeData(
    useMaterial3: true,
    extensions: const [palette],
    colorScheme: colors,
    scaffoldBackgroundColor: palette.canvas,
    textTheme: ThemeData.light().textTheme.copyWith(
      headlineLarge: TextStyle(
        color: palette.ink,
        fontSize: 30,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.7,
      ),
      headlineMedium: TextStyle(
        color: palette.ink,
        fontSize: 24,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.5,
      ),
      headlineSmall: TextStyle(
        color: palette.ink,
        fontSize: 22,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.35,
      ),
      titleLarge: TextStyle(
        color: palette.ink,
        fontSize: 20,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.25,
      ),
      titleMedium: TextStyle(
        color: palette.ink,
        fontSize: 16,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.2,
      ),
      titleSmall: TextStyle(
        color: palette.ink,
        fontSize: 15,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.15,
      ),
      bodyLarge: const TextStyle(
        color: KiviloColors.body,
        fontSize: 16,
        fontWeight: FontWeight.w400,
        height: 1.45,
      ),
      bodyMedium: const TextStyle(
        color: KiviloColors.body,
        fontSize: 14,
        fontWeight: FontWeight.w400,
        height: 1.45,
      ),
      bodySmall: TextStyle(
        color: palette.inkSecondary,
        fontSize: 12,
        fontWeight: FontWeight.w400,
        height: 1.35,
      ),
      labelLarge: TextStyle(
        color: palette.ink,
        fontSize: 14,
        fontWeight: FontWeight.w600,
      ),
      labelMedium: TextStyle(
        color: palette.inkSecondary,
        fontSize: 12,
        fontWeight: FontWeight.w600,
      ),
      labelSmall: TextStyle(
        color: palette.inkSecondary,
        fontSize: 11,
        fontWeight: FontWeight.w600,
        letterSpacing: 0.2,
      ),
    ),
    listTileTheme: ListTileThemeData(
      titleTextStyle: TextStyle(
        color: palette.ink,
        fontSize: 16,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.2,
      ),
      subtitleTextStyle: TextStyle(
        color: palette.inkSecondary,
        fontSize: 12,
        fontWeight: FontWeight.w400,
        height: 1.35,
      ),
    ),
    appBarTheme: AppBarTheme(
      backgroundColor: palette.canvas,
      foregroundColor: palette.ink,
      elevation: 0,
      scrolledUnderElevation: 0.5,
      centerTitle: true,
      systemOverlayStyle: SystemUiOverlayStyle.dark,
      titleTextStyle: TextStyle(
        color: palette.ink,
        fontSize: 18,
        fontWeight: FontWeight.w600,
      ),
    ),
    bottomNavigationBarTheme: const BottomNavigationBarThemeData(
      backgroundColor: Colors.white,
      selectedItemColor: KiviloColors.pinkDark,
      unselectedItemColor: KiviloColors.muted,
      type: BottomNavigationBarType.fixed,
      selectedLabelStyle: TextStyle(
        color: KiviloColors.pinkDark,
        fontSize: 12,
        fontWeight: FontWeight.w600,
      ),
      unselectedLabelStyle: TextStyle(fontSize: 12),
    ),
    cardTheme: CardThemeData(
      color: palette.surface,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: const Color(0xFFEFEFF3),
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide.none,
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide.none,
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: KiviloColors.actionPink, width: 1.5),
      ),
      labelStyle: TextStyle(color: palette.inkSecondary),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: KiviloColors.actionPink,
        foregroundColor: Colors.white,
        overlayColor: Colors.black,
        disabledBackgroundColor: KiviloColors.disabled,
        disabledForegroundColor: KiviloColors.muted,
        minimumSize: const Size(0, 50),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
        shape: _buttonShape,
        textStyle: _buttonText,
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        backgroundColor: KiviloColors.pinkSoft,
        foregroundColor: KiviloColors.pinkDark,
        side: BorderSide.none,
        minimumSize: const Size(0, 50),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
        shape: _buttonShape,
        textStyle: _buttonText,
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        backgroundColor: KiviloColors.pinkSoft,
        foregroundColor: KiviloColors.pinkDark,
        minimumSize: const Size(0, 50),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
        shape: _buttonShape,
        textStyle: _buttonText,
      ),
    ),
    chipTheme: const ChipThemeData(
      backgroundColor: Colors.white,
      secondarySelectedColor: KiviloColors.border,
      showCheckmark: true,
      checkmarkColor: KiviloColors.ink,
      side: BorderSide(color: KiviloColors.field),
      shape: StadiumBorder(),
      labelStyle: TextStyle(fontSize: 14, color: KiviloColors.body),
      secondaryLabelStyle: TextStyle(
        fontSize: 14,
        fontWeight: FontWeight.w600,
        color: KiviloColors.ink,
      ),
    ),
    dividerTheme: DividerThemeData(color: palette.hairline, thickness: 0.5),
    dialogTheme: DialogThemeData(
      backgroundColor: palette.canvas,
      surfaceTintColor: Colors.transparent,
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: palette.canvas,
      modalBackgroundColor: palette.canvas,
      surfaceTintColor: Colors.transparent,
    ),
    pageTransitionsTheme: _pageTransitionsTheme,
  );
}

ThemeData buildKiviloDarkTheme() {
  const palette = KiviloPalette.dark;
  final colors = ColorScheme.fromSeed(
    brightness: Brightness.dark,
    seedColor: KiviloColors.darkRose,
    primary: KiviloColors.darkRose,
    onPrimary: Colors.black,
    surface: palette.canvas,
    onSurface: palette.ink,
    surfaceTint: Colors.transparent,
    surfaceContainerLowest: palette.canvas,
    surfaceContainerLow: palette.surface,
    surfaceContainer: palette.surface,
    surfaceContainerHigh: palette.surfaceRaised,
    surfaceContainerHighest: const Color(0xFF222226),
    error: palette.red,
  );

  return ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    extensions: const [palette],
    colorScheme: colors,
    scaffoldBackgroundColor: palette.canvas,
    textTheme: ThemeData.dark().textTheme.copyWith(
      headlineLarge: TextStyle(
        color: palette.ink,
        fontSize: 30,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.7,
      ),
      headlineMedium: TextStyle(
        color: palette.ink,
        fontSize: 24,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.5,
      ),
      headlineSmall: TextStyle(
        color: palette.ink,
        fontSize: 22,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.35,
      ),
      titleLarge: TextStyle(
        color: palette.ink,
        fontSize: 20,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.25,
      ),
      titleMedium: TextStyle(
        color: palette.ink,
        fontSize: 16,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.2,
      ),
      titleSmall: TextStyle(
        color: palette.ink,
        fontSize: 15,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.15,
      ),
      bodyLarge: const TextStyle(
        color: Color(0xFFE4E4E7),
        fontSize: 16,
        fontWeight: FontWeight.w400,
        height: 1.45,
      ),
      bodyMedium: const TextStyle(
        color: Color(0xFFD4D4D8),
        fontSize: 14,
        fontWeight: FontWeight.w400,
        height: 1.45,
      ),
      bodySmall: TextStyle(
        color: palette.inkSecondary,
        fontSize: 12,
        fontWeight: FontWeight.w400,
        height: 1.35,
      ),
      labelLarge: TextStyle(
        color: palette.ink,
        fontSize: 14,
        fontWeight: FontWeight.w600,
      ),
      labelMedium: TextStyle(
        color: palette.inkSecondary,
        fontSize: 12,
        fontWeight: FontWeight.w600,
      ),
      labelSmall: TextStyle(
        color: palette.inkSecondary,
        fontSize: 11,
        fontWeight: FontWeight.w600,
        letterSpacing: 0.2,
      ),
    ),
    listTileTheme: ListTileThemeData(
      titleTextStyle: TextStyle(
        color: palette.ink,
        fontSize: 16,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.2,
      ),
      subtitleTextStyle: TextStyle(
        color: palette.inkSecondary,
        fontSize: 12,
        fontWeight: FontWeight.w400,
        height: 1.35,
      ),
    ),
    appBarTheme: AppBarTheme(
      backgroundColor: palette.canvas,
      foregroundColor: palette.ink,
      elevation: 0,
      scrolledUnderElevation: 0.5,
      centerTitle: true,
      systemOverlayStyle: SystemUiOverlayStyle.light,
      titleTextStyle: TextStyle(
        color: palette.ink,
        fontSize: 18,
        fontWeight: FontWeight.w600,
      ),
    ),
    bottomNavigationBarTheme: BottomNavigationBarThemeData(
      backgroundColor: palette.canvas,
      selectedItemColor: palette.accent,
      unselectedItemColor: palette.inkSecondary,
      type: BottomNavigationBarType.fixed,
      selectedLabelStyle: TextStyle(
        color: palette.accent,
        fontSize: 12,
        fontWeight: FontWeight.w600,
      ),
      unselectedLabelStyle: const TextStyle(fontSize: 12),
    ),
    cardTheme: CardThemeData(
      color: palette.surface,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: palette.surfaceRaised,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide.none,
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide.none,
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: KiviloColors.darkRose, width: 1.5),
      ),
      labelStyle: TextStyle(color: palette.inkSecondary),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: palette.ctaBg,
        foregroundColor: palette.ctaFg,
        disabledBackgroundColor: palette.surfaceRaised,
        disabledForegroundColor: palette.inkSubtle,
        minimumSize: const Size(0, 50),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
        shape: _buttonShape,
        textStyle: _buttonText,
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        backgroundColor: palette.surfaceRaised,
        foregroundColor: palette.accent,
        side: BorderSide.none,
        minimumSize: const Size(0, 50),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
        shape: _buttonShape,
        textStyle: _buttonText,
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        backgroundColor: palette.surfaceRaised,
        foregroundColor: palette.accent,
        minimumSize: const Size(0, 50),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
        shape: _buttonShape,
        textStyle: _buttonText,
      ),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: palette.surface,
      secondarySelectedColor: palette.pillActiveBg,
      showCheckmark: false,
      checkmarkColor: palette.pillActiveFg,
      side: BorderSide.none,
      shape: const StadiumBorder(),
      labelStyle: TextStyle(fontSize: 14, color: palette.ink),
      secondaryLabelStyle: TextStyle(
        fontSize: 14,
        fontWeight: FontWeight.w600,
        color: palette.pillActiveFg,
      ),
    ),
    dividerTheme: DividerThemeData(color: palette.hairline, thickness: 0.5),
    dialogTheme: DialogThemeData(
      backgroundColor: palette.surface,
      surfaceTintColor: Colors.transparent,
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: palette.surface,
      modalBackgroundColor: palette.surface,
      surfaceTintColor: Colors.transparent,
    ),
    pageTransitionsTheme: _pageTransitionsTheme,
  );
}
