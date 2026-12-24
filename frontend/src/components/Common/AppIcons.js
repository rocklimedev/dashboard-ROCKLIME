import { createElement, forwardRef } from 'react';
import Icon from '@ant-design/icons';
import {
  LuArrowDown,
  LuArrowLeft,
  LuArrowLeftRight,
  LuArrowRight,
  LuArrowUp,
  LuBan,
  LuBarcode,
  LuBell,
  LuBookOpen,
  LuBookOpenText,
  LuCalculator,
  LuCalendar,
  LuCar,
  LuChartColumn,
  LuCheck,
  LuChevronDown,
  LuChevronLeft,
  LuChevronRight,
  LuCircleAlert,
  LuCircleCheck,
  LuCircleChevronDown,
  LuCircleDollarSign,
  LuCircleMinus,
  LuCirclePlus,
  LuCircleUser,
  LuCircleX,
  LuClipboardCheck,
  LuClipboardList,
  LuClock,
  LuClock3,
  LuCloudUpload,
  LuContact,
  LuContactRound,
  LuCopy,
  LuCreditCard,
  LuDatabase,
  LuDownload,
  LuEllipsis,
  LuEllipsisVertical,
  LuEraser,
  LuExternalLink,
  LuEye,
  LuEyeOff,
  LuFileCheck2,
  LuFileLock2,
  LuFilePlus2,
  LuFileText,
  LuFolderOpen,
  LuGripVertical,
  LuHeart,
  LuHistory,
  LuHourglass,
  LuHouse,
  LuIdCard,
  LuImage,
  LuInbox,
  LuIndianRupee,
  LuInfo,
  LuLandmark,
  LuLayoutDashboard,
  LuLayoutGrid,
  LuLink,
  LuList,
  LuListFilter,
  LuLockKeyhole,
  LuLogIn,
  LuLogOut,
  LuMail,
  LuMapPin,
  LuMaximize,
  LuMenu,
  LuMessageSquare,
  LuMessagesSquare,
  LuMinus,
  LuNetwork,
  LuPackage,
  LuPackageOpen,
  LuPaperclip,
  LuPhone,
  LuPlug,
  LuPlus,
  LuPresentation,
  LuPrinter,
  LuRefreshCw,
  LuSave,
  LuScan,
  LuScissors,
  LuSearch,
  LuSend,
  LuSettings,
  LuShare2,
  LuShield,
  LuShieldCheck,
  LuShoppingBag,
  LuShoppingCart,
  LuSplit,
  LuSquarePen,
  LuStar,
  LuStore,
  LuTags,
  LuTicket,
  LuTimer,
  LuTrash2,
  LuTriangleAlert,
  LuTruck,
  LuUndo2,
  LuUpload,
  LuUser,
  LuUserMinus,
  LuUserPlus,
  LuUsers,
  LuWallet,
  LuWorkflow,
  LuWrench,
  LuX,
  LuZoomIn,
} from 'react-icons/lu';

// Keep file formats, brand marks and filled status variants recognizable.
export {
  CheckCircleFilled,
  DeleteFilled,
  ExclamationCircleFilled,
  FileExcelFilled,
  FileExcelOutlined,
  FilePdfFilled,
  FilePdfOutlined,
  LockFilled,
  WhatsAppOutlined,
} from '@ant-design/icons';

// Keep Ant's layout, keyboard handling, rotation and spin while swapping the artwork.
function actionIcon(Glyph, label) {
  // Ant already animates the wrapper. Avoid spinning the inner SVG a second time.
  const Artwork = (props) =>
    createElement(Glyph, { ...props, className: undefined, fill: 'none', strokeWidth: 1.8 });
  const Component = forwardRef((props, ref) =>
    createElement(Icon, { 'aria-label': label, ...props, ref, component: Artwork }),
  );
  Component.displayName = label;
  return Component;
}

export const AccountBookOutlined = actionIcon(LuBookOpenText, 'account book');
export const ApartmentOutlined = actionIcon(LuWorkflow, 'apartment');
export const ApiOutlined = actionIcon(LuPlug, 'api');
export const AppstoreOutlined = actionIcon(LuLayoutGrid, 'appstore');
export const ArrowDownOutlined = actionIcon(LuArrowDown, 'arrow down');
export const ArrowLeftOutlined = actionIcon(LuArrowLeft, 'arrow left');
export const ArrowRightOutlined = actionIcon(LuArrowRight, 'arrow right');
export const ArrowUpOutlined = actionIcon(LuArrowUp, 'arrow up');
export const AuditOutlined = actionIcon(LuClipboardCheck, 'audit');
export const BankOutlined = actionIcon(LuLandmark, 'bank');
export const BarChartOutlined = actionIcon(LuChartColumn, 'bar chart');
export const BarcodeOutlined = actionIcon(LuBarcode, 'barcode');
export const BellOutlined = actionIcon(LuBell, 'bell');
export { LuLogOut as BiLogOut };
export { LuTrash2 as BiTrash };
export const BookOutlined = actionIcon(LuBookOpen, 'book');
export const CalculatorOutlined = actionIcon(LuCalculator, 'calculator');
export const CalendarOutlined = actionIcon(LuCalendar, 'calendar');
export const CarOutlined = actionIcon(LuCar, 'car');
export const CheckCircleOutlined = actionIcon(LuCircleCheck, 'check circle');
export const CheckOutlined = actionIcon(LuCheck, 'check');
export const ClearOutlined = actionIcon(LuEraser, 'clear');
export const ClockCircleOutlined = actionIcon(LuClock3, 'clock circle');
export const CloseCircleOutlined = actionIcon(LuCircleX, 'close circle');
export const CloseOutlined = actionIcon(LuX, 'close');
export const CloudSyncOutlined = actionIcon(LuRefreshCw, 'cloud sync');
export const CloudUploadOutlined = actionIcon(LuCloudUpload, 'cloud upload');
export const ClusterOutlined = actionIcon(LuNetwork, 'cluster');
export const CommentOutlined = actionIcon(LuMessagesSquare, 'comment');
export const ContactsOutlined = actionIcon(LuContact, 'contacts');
export const CopyOutlined = actionIcon(LuCopy, 'copy');
export const DashboardOutlined = actionIcon(LuLayoutDashboard, 'dashboard');
export const DatabaseOutlined = actionIcon(LuDatabase, 'database');
export const DeleteOutlined = actionIcon(LuTrash2, 'delete');
export const DollarOutlined = actionIcon(LuCircleDollarSign, 'dollar');
export const DownCircleOutlined = actionIcon(LuCircleChevronDown, 'down circle');
export const DownOutlined = actionIcon(LuChevronDown, 'down');
export const DownloadOutlined = actionIcon(LuDownload, 'download');
export const EditOutlined = actionIcon(LuSquarePen, 'edit');
export const EllipsisOutlined = actionIcon(LuEllipsis, 'ellipsis');
export const EnvironmentOutlined = actionIcon(LuMapPin, 'environment');
export const ExclamationCircleOutlined = actionIcon(LuCircleAlert, 'exclamation circle');
export const ExpandOutlined = actionIcon(LuMaximize, 'expand');
export const ExportOutlined = actionIcon(LuExternalLink, 'export');
export const EyeInvisibleOutlined = actionIcon(LuEyeOff, 'eye invisible');
export const EyeOutlined = actionIcon(LuEye, 'eye');
export { LuBell as FaBell };
export { LuPackageOpen as FaBoxOpen };
export { LuSettings as FaCog };
export { LuCircleAlert as FaExclamationCircle };
export { LuFileText as FaFileAlt };
export { LuHouse as FaHome };
export { LuIdCard as FaIdCard };
export { LuList as FaListUl };
export { LuIndianRupee as FaRupeeSign };
export { LuShoppingBag as FaShoppingBag };
export { LuShoppingCart as FaShoppingCart };
export { LuLogIn as FaSignInAlt };
export { LuStore as FaStore };
export { LuTags as FaTags };
export { LuLayoutGrid as FaThLarge };
export { LuUser as FaUser };
export { LuCircleUser as FaUserCircle };
export { LuUsers as FaUsers };
export { LuArrowRight as FiArrowRight };
export { LuClock as FiClock };
export { LuFileText as FiFileText };
export { LuRefreshCw as FiRefreshCw };
export { LuShoppingCart as FiShoppingCart };
export const FieldTimeOutlined = actionIcon(LuTimer, 'field time');
export const FileAddOutlined = actionIcon(LuFilePlus2, 'file add');
export const FileDoneOutlined = actionIcon(LuFileCheck2, 'file done');
export const FileProtectOutlined = actionIcon(LuFileLock2, 'file protect');
export const FileTextOutlined = actionIcon(LuFileText, 'file text');
export const FilterOutlined = actionIcon(LuListFilter, 'filter');
export const FolderOpenOutlined = actionIcon(LuFolderOpen, 'folder open');
export const FormOutlined = actionIcon(LuSquarePen, 'form');
export const FundProjectionScreenOutlined = actionIcon(LuPresentation, 'fund projection screen');
export const HeartOutlined = actionIcon(LuHeart, 'heart');
export { LuFileText as HiDocumentText };
export const HistoryOutlined = actionIcon(LuHistory, 'history');
export const HolderOutlined = actionIcon(LuGripVertical, 'holder');
export const HomeOutlined = actionIcon(LuHouse, 'home');
export const HourglassOutlined = actionIcon(LuHourglass, 'hourglass');
export const IdcardOutlined = actionIcon(LuIdCard, 'idcard');
export const InboxOutlined = actionIcon(LuInbox, 'inbox');
export const InfoCircleOutlined = actionIcon(LuInfo, 'info circle');
export const LeftOutlined = actionIcon(LuChevronLeft, 'left');
export const LinkOutlined = actionIcon(LuLink, 'link');
export const LockOutlined = actionIcon(LuLockKeyhole, 'lock');
export const LoginOutlined = actionIcon(LuLogIn, 'login');
export const LogoutOutlined = actionIcon(LuLogOut, 'logout');
export const MailOutlined = actionIcon(LuMail, 'mail');
export { LuTicket as MdLocalActivity };
export { LuPackage as MdOutlineInventory2 };
export { LuTriangleAlert as MdWarningAmber };
export const MenuOutlined = actionIcon(LuMenu, 'menu');
export const MessageOutlined = actionIcon(LuMessageSquare, 'message');
export const MinusCircleOutlined = actionIcon(LuCircleMinus, 'minus circle');
export const MinusOutlined = actionIcon(LuMinus, 'minus');
export const MoreOutlined = actionIcon(LuEllipsisVertical, 'more');
export const PaperClipOutlined = actionIcon(LuPaperclip, 'paper clip');
export const PayCircleOutlined = actionIcon(LuCreditCard, 'pay circle');
export const PhoneOutlined = actionIcon(LuPhone, 'phone');
export const PictureOutlined = actionIcon(LuImage, 'picture');
export const PlusCircleOutlined = actionIcon(LuCirclePlus, 'plus circle');
export const PlusOutlined = actionIcon(LuPlus, 'plus');
export const PrinterOutlined = actionIcon(LuPrinter, 'printer');
export const ProfileOutlined = actionIcon(LuClipboardList, 'profile');
export const ReconciliationOutlined = actionIcon(LuClipboardCheck, 'reconciliation');
export const ReloadOutlined = actionIcon(LuRefreshCw, 'reload');
export const RightOutlined = actionIcon(LuChevronRight, 'right');
export const RollbackOutlined = actionIcon(LuUndo2, 'rollback');
export const SafetyCertificateOutlined = actionIcon(LuShieldCheck, 'safety certificate');
export const SafetyOutlined = actionIcon(LuShield, 'safety');
export const SaveOutlined = actionIcon(LuSave, 'save');
export const ScanOutlined = actionIcon(LuScan, 'scan');
export const ScissorOutlined = actionIcon(LuScissors, 'scissor');
export const SearchOutlined = actionIcon(LuSearch, 'search');
export const SendOutlined = actionIcon(LuSend, 'send');
export const SettingOutlined = actionIcon(LuSettings, 'setting');
export const ShareAltOutlined = actionIcon(LuShare2, 'share alt');
export const ShopOutlined = actionIcon(LuStore, 'shop');
export const ShoppingCartOutlined = actionIcon(LuShoppingCart, 'shopping cart');
export const ShoppingOutlined = actionIcon(LuShoppingBag, 'shopping');
export const SolutionOutlined = actionIcon(LuContactRound, 'solution');
export const SplitCellsOutlined = actionIcon(LuSplit, 'split cells');
export const StarOutlined = actionIcon(LuStar, 'star');
export const StopOutlined = actionIcon(LuBan, 'stop');
export const SwapOutlined = actionIcon(LuArrowLeftRight, 'swap');
export const TagsOutlined = actionIcon(LuTags, 'tags');
export const TeamOutlined = actionIcon(LuUsers, 'team');
export const ToolOutlined = actionIcon(LuWrench, 'tool');
export const TruckOutlined = actionIcon(LuTruck, 'truck');
export const UnorderedListOutlined = actionIcon(LuList, 'unordered list');
export const UploadOutlined = actionIcon(LuUpload, 'upload');
export const UserAddOutlined = actionIcon(LuUserPlus, 'user add');
export const UserDeleteOutlined = actionIcon(LuUserMinus, 'user delete');
export const UserOutlined = actionIcon(LuUser, 'user');
export const WalletOutlined = actionIcon(LuWallet, 'wallet');
export const WarningOutlined = actionIcon(LuTriangleAlert, 'warning');
export const ZoomInOutlined = actionIcon(LuZoomIn, 'zoom in');
