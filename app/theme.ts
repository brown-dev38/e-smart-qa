import type { ThemeConfig } from "antd";

/**
 * โทนสีหลักของระบบ: เขียว + sidebar เขียวเข้ม
 * ใช้ค่าเดียวกันนี้ทั้งใน antd theme และ CSS variables ใน globals.css
 */
export const palette = {
  primary: "#32745B", // ปุ่มหลัก, focus ของ input
  primaryHover: "#245E47",
  greenDark: "#204D3C", // หัวข้อ, ชื่อบน top bar, ไอคอนหลัก
  activeMenu: "#2F6A52", // พื้นเมนู sidebar ที่เลือก
  mint: "#EDF5EF", // พื้นอ่อน, สถานะที่เลือก
  text: "#243E34",
  muted: "#6E7D73",
  mutedAlt: "#7B8776",
  border: "#E1E8DC",
  borderAlt: "#DDE4D8",
  pageBg: "#F3F6F1", // พื้นหลังหน้า admin
  publicBg: "#FDFEFC", // พื้นหลังหน้าสาธารณะ (เช่น login)
  card: "#FFFFFF",

  sidebarBg: "#17392D",
  sidebarFg: "#C9DDD1",
  sidebarMuted: "#7FA592",
  sidebarHover: "#FFFFFF12",
  focusRing: "#F2C46D",
  countBadge: "#E07A4F",

  danger: "#B14A33",
  dangerHover: "#923A26",
  errorText: "#A3391F",
  error: "#B8432A",
  alertBorder: "#ECC5B9",
  alertBg: "#FFFAF8",
} as const;

/** Status badges: light background + dark text, fully rounded. */
export const statusColors = {
  warning: { bg: "#FDF0DC", text: "#8A5A12" },
  info: { bg: "#E6EFFA", text: "#2D5A8A" },
  success: { bg: "#E3F2E6", text: "#2C6B3C" },
  error: { bg: "#FBE6E1", text: "#9C3820" },
  neutral: { bg: "#EEF2EB", text: "#4F6248" },
} as const;

export const antdTheme: ThemeConfig = {
  token: {
    colorPrimary: palette.primary,
    colorPrimaryHover: palette.primaryHover,
    colorInfo: statusColors.info.text,
    colorSuccess: statusColors.success.text,
    colorWarning: statusColors.warning.text,
    colorError: palette.error,
    colorErrorText: palette.errorText,
    colorLink: palette.primary,
    colorLinkHover: palette.primaryHover,
    colorText: palette.text,
    colorTextHeading: palette.greenDark,
    colorTextSecondary: palette.muted,
    colorTextDescription: palette.muted,
    colorBorder: palette.borderAlt,
    colorBorderSecondary: palette.border,
    colorBgLayout: palette.pageBg,
    colorBgContainer: palette.card,
    controlItemBgActive: palette.mint,
    controlItemBgActiveHover: palette.mint,
    borderRadius: 10,
    fontFamily: "var(--font-thai), system-ui, sans-serif",
    fontSize: 15,
  },
  components: {
    Layout: {
      headerBg: palette.card,
      headerHeight: 64,
      headerPadding: "0 20px",
      siderBg: "transparent",
      bodyBg: palette.pageBg,
    },
    Menu: {
      itemBg: "transparent",
      subMenuItemBg: "transparent",
      itemColor: palette.sidebarFg,
      itemHoverBg: palette.sidebarHover,
      itemHoverColor: "#FFFFFF",
      itemActiveBg: palette.sidebarHover,
      // Active item: solid green chip, no side border.
      itemSelectedBg: palette.activeMenu,
      itemSelectedColor: "#FFFFFF",
      subMenuItemSelectedColor: "#FFFFFF",
      groupTitleColor: palette.sidebarMuted,
      popupBg: palette.sidebarBg,
      itemBorderRadius: 10,
      itemMarginInline: 10,
      iconSize: 18,
      collapsedIconSize: 18,
      activeBarBorderWidth: 0,
    },
    Button: {
      // Danger buttons use their own red, separate from error text and icons.
      colorError: palette.danger,
      colorErrorHover: palette.dangerHover,
      colorErrorActive: palette.dangerHover,
    },
    Badge: {
      colorError: palette.countBadge,
    },
    Alert: {
      colorErrorBorder: palette.alertBorder,
      colorErrorBg: palette.alertBg,
    },
    Card: {
      headerFontSize: 16,
    },
    Table: {
      headerBg: palette.mint,
      headerColor: palette.greenDark,
    },
  },
};
