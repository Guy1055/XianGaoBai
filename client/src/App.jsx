import { useEffect, useMemo, useState } from "react";

const API = import.meta.env.VITE_API_URL || "/api";
const tabs = [
  "הזמן משלוח / איסוף עצמי",
  "הזמן מקום",
  "ניהול הזמנות",
  "הצטרפות למועדון",
  "ניהול משתמש",
  "מסך מנהלים",
  "הזמנות קודמות",
  "אודות",
];
const roleLabel = (role) => {
  if (role === "admin") return "אדמין";
  if (role === "restaurant_manager") return "מנהל מסעדה";
  if (role === "hostess") return "מארחת";
  return "לקוח";
};
const dishCategories = ["הכל", "ראשונות", "עיקריות", "קינוחים", "שתייה"];
const toDateKey = (dateObj) => dateObj.toISOString().slice(0, 10);
const POINTS_PER_NIS = 10;
const hostessSlots = [
  ["12:00", "13:30"], ["13:30", "15:00"], ["15:00", "16:30"], ["16:30", "18:00"],
  ["18:00", "19:30"], ["19:30", "21:00"], ["21:00", "22:30"], ["22:30", "24:00"],
];
const roleTabAccess = {
  customer: [
    "הזמן משלוח / איסוף עצמי",
    "הזמן מקום",
    "הצטרפות למועדון",
    "ניהול משתמש",
    "הזמנות קודמות",
    "אודות",
  ],
  admin: tabs,
  restaurant_manager: ["מסך מנהלים"],
  hostess: ["ניהול הזמנות"],
};

/** כמו בהרשמה: "רחוב, עיר" — כולל פורמט ישן: "... שבתל אביב" / "... שברמת גן" */
function parseAddress(full) {
  const s = String(full ?? "").trim();
  const sep = ", ";
  const i = s.indexOf(sep);
  if (i !== -1) {
    return { street: s.slice(0, i).trim(), city: s.slice(i + sep.length).trim() };
  }
  const telAvivSuffix = " שבתל אביב";
  if (s.endsWith(telAvivSuffix)) {
    return { street: s.slice(0, -telAvivSuffix.length).trim(), city: "תל אביב" };
  }
  const ramatGanSuffix = " שברמת גן";
  if (s.endsWith(ramatGanSuffix)) {
    return { street: s.slice(0, -ramatGanSuffix.length).trim(), city: "רמת גן" };
  }
  return { street: s, city: "" };
}

function combineAddress(street, city) {
  return `${String(street ?? "").trim()}, ${String(city ?? "").trim()}`;
}

/** אורך PAN סטנדרטי (Visa/Mastercard וכו') */
const CARD_DIGITS_LEN = 16;

function digitsOnly(s) {
  return String(s ?? "").replace(/\D/g, "");
}

function formatCardNumberInput(raw) {
  const d = digitsOnly(raw).slice(0, CARD_DIGITS_LEN);
  const parts = [];
  for (let i = 0; i < d.length; i += 4) parts.push(d.slice(i, i + 4));
  return parts.join(" ");
}

function formatExpiryInput(raw) {
  const d = digitsOnly(raw).slice(0, 4);
  if (d.length <= 2) return d;
  return `${d.slice(0, 2)}/${d.slice(2)}`;
}

function formatCvvInput(raw) {
  return digitsOnly(raw).slice(0, 3);
}

function validatePaymentDetails({ cardNumber, expiry, cvv }) {
  const cardDigits = digitsOnly(cardNumber);
  if (cardDigits.length !== CARD_DIGITS_LEN) {
    return `מספר כרטיס חייב להכיל בדיוק ${CARD_DIGITS_LEN} ספרות`;
  }
  if (digitsOnly(cvv).length !== 3) {
    return "יש להזין בדיוק 3 ספרות ב-CVV";
  }
  const exp = String(expiry ?? "").trim();
  if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(exp)) {
    return "תוקף חייב להיות בפורמט MM/YY (חודש ושנה בשני ספרות)";
  }
  return null;
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
}

function isLikelyHttpUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function validateAuthForm(mode, form) {
  const email = String(form.email || "").trim();
  const password = String(form.password || "");
  if (!isValidEmail(email)) return "יש להזין כתובת אימייל תקינה";
  if (password.length < 6) return "הסיסמה חייבת להכיל לפחות 6 תווים";
  if (mode === "register") {
    if (String(form.name || "").trim().length < 2) return "שם מלא חייב להכיל לפחות 2 תווים";
    if (String(form.street || "").trim().length < 2) return "רחוב חייב להכיל לפחות 2 תווים";
    if (String(form.city || "").trim().length < 2) return "עיר חייבת להכיל לפחות 2 תווים";
  }
  return null;
}

function validateProfileForm(profile) {
  if (String(profile.name || "").trim().length < 2) return "שם מלא חייב להכיל לפחות 2 תווים";
  if (String(profile.street || "").trim().length < 2) return "רחוב חייב להכיל לפחות 2 תווים";
  if (String(profile.city || "").trim().length < 2) return "עיר חייבת להכיל לפחות 2 תווים";
  return null;
}

function validateClubReason(reason) {
  if (String(reason || "").trim().length < 10) return "יש לכתוב סיבה באורך של לפחות 10 תווים";
  return null;
}

function validateCouponInput(couponCode) {
  const code = String(couponCode || "").trim();
  if (!code) return null;
  const normalized = code.toUpperCase();
  if (!["15SHEKEL", "10PERCENT"].includes(normalized)) {
    return "קוד קופון לא תקין. קודים זמינים: 15SHEKEL או 10PERCENT";
  }
  return null;
}

function validateDishDraft(draft) {
  if (String(draft.name || "").trim().length < 2) return "שם מנה חייב להכיל לפחות 2 תווים";
  if (String(draft.description || "").trim().length < 5) return "תיאור מנה חייב להכיל לפחות 5 תווים";
  if (!dishCategories.includes(String(draft.category || "")) || draft.category === "הכל") {
    return "יש לבחור קטגוריה תקינה למנה";
  }
  const price = Number(draft.price);
  if (!Number.isFinite(price) || price <= 0) return "מחיר מנה חייב להיות מספר חיובי";
  if (!isLikelyHttpUrl(draft.image_url)) return "יש להזין קישור תמונה תקין (http/https)";
  return null;
}

function validateAdminUserDraft(draft, mode) {
  if (String(draft.name || "").trim().length < 2) return "שם מלא חייב להכיל לפחות 2 תווים";
  if (String(draft.street || "").trim().length < 2) return "רחוב חייב להכיל לפחות 2 תווים";
  if (String(draft.city || "").trim().length < 2) return "עיר חייבת להכיל לפחות 2 תווים";
  if (!["customer", "admin", "restaurant_manager", "hostess"].includes(String(draft.role || ""))) {
    return "יש לבחור סוג הרשאה תקין";
  }
  if (!Number.isFinite(Number(draft.loyalty_points)) || Number(draft.loyalty_points) < 0) {
    return "כמות נקודות חייבת להיות מספר אפס או יותר";
  }
  const password = String(draft.password || "");
  if (mode === "create") {
    if (!isValidEmail(draft.email)) return "יש להזין כתובת אימייל תקינה";
    if (password.length < 6) return "סיסמה למשתמש חדש חייבת להכיל לפחות 6 תווים";
  } else if (password && password.length < 6) {
    return "אם מזינים סיסמה חדשה, היא חייבת להכיל לפחות 6 תווים";
  }
  return null;
}

const SECTION_BANNER_W = 960;
const SECTION_BANNER_H = 180;

function sectionBannerUrl(photoId, w) {
  return `https://images.unsplash.com/${photoId}?auto=format&fit=crop&w=${w}&q=72`;
}

function SectionBanner({ photoId, alt }) {
  const wSmall = 640;
  const wLarge = 960;
  const small = sectionBannerUrl(photoId, wSmall);
  const large = sectionBannerUrl(photoId, wLarge);
  return (
    <div className="section-image-wrap">
      <img
        className="section-image"
        src={large}
        srcSet={`${small} ${wSmall}w, ${large} ${wLarge}w`}
        sizes="(max-width: 1200px) 100vw, min(100vw, 1180px)"
        width={SECTION_BANNER_W}
        height={SECTION_BANNER_H}
        alt={alt}
        loading="lazy"
        decoding="async"
      />
    </div>
  );
}

function HelpBadge({ text, label = "הסבר" }) {
  return (
    <span className="inline-help" tabIndex={0} aria-label={label}>
      ?
      <span className="inline-help-tooltip">{text}</span>
    </span>
  );
}

function FieldLabelWithHelp({ label, helpText }) {
  return (
    <div className="field-label-with-help">
      <label className="field-label">{label}</label>
      <HelpBadge text={helpText} label={`הסבר לשדה ${label}`} />
    </div>
  );
}

function buildCalendarDays(monthDate) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const leading = firstDay.getDay();
  const cells = [];
  for (let i = 0; i < leading; i += 1) cells.push(null);
  for (let day = 1; day <= lastDay.getDate(); day += 1) {
    cells.push(new Date(year, month, day));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

async function request(path, { method = "GET", body, token } = {}) {
  try {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "שגיאה");
    return data;
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error("אין חיבור לשרת. בדוק שה־API רץ על פורט 3000.");
    }
    throw error;
  }
}

function App() {
  const [token, setToken] = useState(localStorage.getItem("token") || "");
  const [user, setUser] = useState(null);
  const [tab, setTab] = useState(tabs[0]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const [dishes, setDishes] = useState([]);
  const [history, setHistory] = useState([]);
  const [slots, setSlots] = useState([]);
  const [myReservation, setMyReservation] = useState(null);
  const [reservationDate, setReservationDate] = useState("");
  const [calendarMonth, setCalendarMonth] = useState(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [myClubRequest, setMyClubRequest] = useState(null);

  const [cart, setCart] = useState([]);
  const [orderStep, setOrderStep] = useState(1);
  const [dishCategoryFilter, setDishCategoryFilter] = useState("הכל");
  const [orderType, setOrderType] = useState("pickup");
  const [usePoints, setUsePoints] = useState(false);
  const [couponCode, setCouponCode] = useState("");
  const [paymentDetails, setPaymentDetails] = useState({ cardNumber: "", expiry: "", cvv: "" });
  const [orderResult, setOrderResult] = useState(null);

  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({ name: "", email: "", password: "", city: "", street: "" });

  const [clubReason, setClubReason] = useState("");
  const [profile, setProfile] = useState({ name: "", street: "", city: "" });
  const [adminPanel, setAdminPanel] = useState("");
  const [adminUsers, setAdminUsers] = useState([]);
  const [adminDishes, setAdminDishes] = useState([]);
  const [adminDishSearch, setAdminDishSearch] = useState("");
  const [adminUserSearch, setAdminUserSearch] = useState("");
  const [adminClubRequests, setAdminClubRequests] = useState([]);
  const [adminDishModal, setAdminDishModal] = useState({ type: "", dish: null });
  const [adminDishDraft, setAdminDishDraft] = useState({ name: "", description: "", image_url: "", category: "עיקריות", price: "" });
  const [confirmDeleteDish, setConfirmDeleteDish] = useState(false);
  const [adminUserModal, setAdminUserModal] = useState({ type: "", user: null });
  const [adminUserDraft, setAdminUserDraft] = useState({ name: "", email: "", password: "", street: "", city: "", role: "customer", is_club_member: false, loyalty_points: 0 });
  const [flashVisible, setFlashVisible] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [reservationConfirmOpen, setReservationConfirmOpen] = useState(false);
  const [pendingReservationSlot, setPendingReservationSlot] = useState(null);
  const [hostessOrders, setHostessOrders] = useState([]);
  const [hostessReservations, setHostessReservations] = useState({ user_reservations: [], hostess_reservations: [] });
  const [hostessDraft, setHostessDraft] = useState({
    guest_name: "",
    guest_phone: "",
    reservation_date: "",
    slot_start: "",
    slot_end: "",
  });

  const totals = useMemo(() => {
    const subtotal = cart.reduce((sum, row) => {
      return sum + Number(row.price) * row.quantity;
    }, 0);
    const baseDeliveryFee = orderType === "delivery" ? 18 : 0;
    const deliveryWaiver = orderType === "delivery" && user?.is_club_member ? 18 : 0;
    const deliveryFee = Math.max(0, baseDeliveryFee - deliveryWaiver);
    const clubDiscount = user?.is_club_member ? subtotal * 0.1 : 0;
    const coupon = couponCode.trim().toUpperCase();
    const couponDiscount = coupon === "15SHEKEL" ? 15 : coupon === "10PERCENT" ? subtotal * 0.1 : 0;
    const beforePoints = Math.max(0, subtotal + deliveryFee - clubDiscount - couponDiscount);
    const pointsUsed = usePoints ? Math.min(Number(user?.loyalty_points || 0), beforePoints * POINTS_PER_NIS) : 0;
    const pointsDiscount = pointsUsed / POINTS_PER_NIS;
    return {
      subtotal,
      baseDeliveryFee,
      deliveryWaiver,
      deliveryFee,
      clubDiscount,
      couponDiscount,
      pointsUsed,
      pointsDiscount,
      final: Math.max(0, beforePoints - pointsDiscount),
    };
  }, [cart, orderType, user, couponCode, usePoints]);

  const todayKey = toDateKey(new Date());
  const calendarDays = useMemo(() => buildCalendarDays(calendarMonth), [calendarMonth]);

  /** שעת הגעה משוערת למשלוח — תואם ל־PICKUP_HOURS בשרת (שעה מהזמן יצירת ההזמנה) */
  const deliveryEtaText = useMemo(() => {
    if (!orderResult?.created_at || orderResult.order_type !== "delivery") return null;
    return new Date(new Date(orderResult.created_at).getTime() + 3600000).toLocaleTimeString("he-IL", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }, [orderResult]);

  const filteredAdminDishes = useMemo(() => {
    const q = adminDishSearch.trim();
    if (!q) return adminDishes;
    const needle = q.toLowerCase();
    return adminDishes.filter((d) => {
      const blob = `${d.name ?? ""} ${d.description ?? ""} ${d.category ?? ""}`.toLowerCase();
      return blob.includes(needle);
    });
  }, [adminDishes, adminDishSearch]);

  const filteredAdminUsers = useMemo(() => {
    const q = adminUserSearch.trim();
    if (!q) return adminUsers;
    const needle = q.toLowerCase();
    return adminUsers.filter((u) => {
      const roleHe = roleLabel(u.role);
      const club = u.is_club_member ? "חבר" : "לא חבר";
      const pts = String(Number(u.loyalty_points || 0));
      const blob = `${u.name ?? ""} ${u.email ?? ""} ${u.address ?? ""} ${u.role ?? ""} ${roleHe} ${club} ${pts}`.toLowerCase();
      return blob.includes(needle);
    });
  }, [adminUsers, adminUserSearch]);

  const allowedTabs = useMemo(() => {
    return roleTabAccess[user?.role] || roleTabAccess.customer;
  }, [user?.role]);

  const loadBase = async (activeToken = token) => {
    if (!activeToken) return;
    const [me, dishesData, historyData, resvData, clubData] = await Promise.all([
      request("/me", { token: activeToken }),
      request("/dishes", { token: activeToken }),
      request("/orders/history", { token: activeToken }),
      request("/reservations/me", { token: activeToken }),
      request("/club-requests/me", { token: activeToken }),
    ]);
    setUser(me);
    setProfile({ name: me.name, ...parseAddress(me.address) });
    setDishes(dishesData);
    setHistory(historyData);
    setMyReservation(resvData);
    setMyClubRequest(clubData);
  };
  useEffect(() => {
    if (!token || !reservationDate || myReservation) return;
    request(`/reservations/slots?date=${reservationDate}`, { token })
      .then(setSlots)
      .catch((e) => setError(e.message));
  }, [reservationDate, token, myReservation]);


  useEffect(() => {
    loadBase().catch((e) => setError(e.message));
  }, [token]);

  useEffect(() => {
    if (!notice && !error) {
      setFlashVisible(false);
      return;
    }
    setFlashVisible(true);
    const timer = setTimeout(() => {
      setFlashVisible(false);
      setTimeout(() => {
        setNotice("");
        setError("");
      }, 220);
    }, 4000);
    return () => clearTimeout(timer);
  }, [notice, error]);

  const dismissFlash = () => {
    setFlashVisible(false);
    setTimeout(() => {
      setNotice("");
      setError("");
    }, 220);
  };

  useEffect(() => {
    setNotice("");
    setError("");
  }, [tab]);

  useEffect(() => {
    if (tab !== tabs[0]) setOrderStep(1);
  }, [tab]);

  const authSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");
    try {
      const authErr = validateAuthForm(authMode, authForm);
      if (authErr) return setError(authErr);
      const endpoint = authMode === "login" ? "/auth/login" : "/auth/register";
      const payload = authMode === "login"
        ? { email: authForm.email.trim(), password: authForm.password }
        : {
            name: authForm.name,
            email: authForm.email.trim(),
            password: authForm.password,
            address: combineAddress(authForm.street, authForm.city),
          };
      const data = await request(endpoint, { method: "POST", body: payload });
      localStorage.setItem("token", data.token);
      setToken(data.token);
      setAuthForm({ name: "", email: "", password: "", city: "", street: "" });
      setAuthMode("login");
    } catch (err) {
      setError(err.message);
    }
  };

  const addToCart = (dish) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.id === dish.id);
      if (!existing) return [...prev, { ...dish, quantity: 1 }];
      return prev.map((item) =>
        item.id === dish.id ? { ...item, quantity: item.quantity + 1 } : item
      );
    });
  };

  const updateCartQuantity = (dishId, nextQty) => {
    const qty = Math.max(1, Number(nextQty || 1));
    setCart((prev) => prev.map((item) => (item.id === dishId ? { ...item, quantity: qty } : item)));
  };

  const placeOrder = async () => {
    setError("");
    const couponErr = validateCouponInput(couponCode);
    if (couponErr) {
      setError(couponErr);
      return;
    }
    const payErr = validatePaymentDetails(paymentDetails);
    if (payErr) {
      setError(payErr);
      return;
    }
    try {
      const result = await request("/orders", {
        method: "POST",
        token,
        body: {
          order_type: orderType,
          use_points: usePoints,
          coupon_code: couponCode || null,
          payment_card_number: paymentDetails.cardNumber,
          payment_expiry: paymentDetails.expiry,
          payment_cvv: paymentDetails.cvv,
          items: cart.map((c) => ({ dish_id: c.id, quantity: c.quantity })),
        },
      });
      setOrderResult(result);
      setCart([]);
      setPaymentDetails({ cardNumber: "", expiry: "", cvv: "" });
      setCouponCode("");
      setUsePoints(false);
      setNotice(result.message);
      setOrderStep(4);
      await loadBase();
    } catch (err) {
      setError(err.message);
    }
  };

  const bookTable = async (slot) => {
    try {
      await request("/reservations", { method: "POST", token, body: { ...slot, reservation_date: reservationDate } });
      setNotice("השולחן הוזמן בהצלחה");
      await loadBase();
    } catch (err) {
      setError(err.message);
    }
  };

  const cancelReservation = async () => {
    await request("/reservations/me", { method: "DELETE", token });
    setNotice("ההזמנה בוטלה");
    await loadBase();
  };

  const createHostessReservation = async () => {
    setError("");
    const guestName = String(hostessDraft.guest_name || "").trim();
    const guestPhone = String(hostessDraft.guest_phone || "").trim();
    const guestPhoneDigits = guestPhone.replace(/\D/g, "");
    if (guestName.length < 2) return setError("שם האורח חייב להכיל לפחות 2 תווים");
    if (guestPhoneDigits.length !== 10) return setError("טלפון האורח חייב להכיל בדיוק 10 ספרות");
    if (!hostessDraft.reservation_date || !hostessDraft.slot_start || !hostessDraft.slot_end) {
      return setError("יש למלא תאריך וסלוט");
    }
    try {
      await request("/hostess/reservations", {
        method: "POST",
        token,
        body: { ...hostessDraft, guest_phone: guestPhoneDigits },
      });
      setNotice("הוזמן מקום חדש בהצלחה");
      setHostessDraft({ guest_name: "", guest_phone: "", reservation_date: "", slot_start: "", slot_end: "" });
      await loadHostess();
    } catch (err) {
      setError(err.message);
    }
  };

  const cancelManagedReservation = async (source, id) => {
    try {
      await request(`/hostess/reservations/${source}/${id}`, { method: "DELETE", token });
      setNotice("התור בוטל");
      await loadHostess();
    } catch (err) {
      setError(err.message);
    }
  };

  const openReservationConfirm = (slot) => {
    setError("");
    if (!reservationDate) {
      setError("יש לבחור תאריך להזמנה");
      return;
    }
    setPendingReservationSlot(slot);
    setReservationConfirmOpen(true);
  };

  const confirmReservationBooking = async () => {
    if (!pendingReservationSlot) return;
    setReservationConfirmOpen(false);
    await bookTable(pendingReservationSlot);
    setPendingReservationSlot(null);
  };

  const requestClub = async () => {
    setError("");
    try {
      const clubErr = validateClubReason(clubReason);
      if (clubErr) {
        setError(clubErr);
        return;
      }
      await request("/club-requests", { method: "POST", token, body: { reason: clubReason } });
      setClubReason("");
      setNotice("הבקשה נשלחה");
      await loadBase();
    } catch (err) {
      setError(err.message);
    }
  };

  const saveProfile = async () => {
    setError("");
    const profileErr = validateProfileForm(profile);
    if (profileErr) return setError(profileErr);
    try {
      await request("/me", {
        method: "PUT",
        token,
        body: { name: profile.name, address: combineAddress(profile.street, profile.city) },
      });
      setNotice("פרטי המשתמש עודכנו");
      await loadBase();
    } catch (err) {
      setError(err.message);
    }
  };

  const loadAdmin = async () => {
    if (!["admin", "restaurant_manager"].includes(user?.role)) return;
    const [users, dishesList, requests] = await Promise.all([
      request("/admin/users", { token }),
      request("/admin/dishes", { token }),
      request("/admin/club-requests", { token }),
    ]);
    setAdminUsers(users);
    setAdminDishes(dishesList);
    setAdminClubRequests(requests);
  };

  const loadHostess = async () => {
    if (!["admin", "hostess"].includes(user?.role)) return;
    const [ordersData, reservationsData] = await Promise.all([
      request("/hostess/orders", { token }),
      request("/hostess/reservations", { token }),
    ]);
    setHostessOrders(ordersData);
    setHostessReservations(reservationsData);
  };

  useEffect(() => {
    if (adminPanel) loadAdmin().catch((e) => setError(e.message));
  }, [adminPanel]);

  useEffect(() => {
    if (tab === "ניהול הזמנות") loadHostess().catch((e) => setError(e.message));
  }, [tab, user?.role]);

  useEffect(() => {
    if (!allowedTabs.includes(tab)) {
      setTab(allowedTabs[0] || tabs[0]);
    }
  }, [allowedTabs, tab]);

  const openDishModal = (type, dish = null) => {
    setAdminDishModal({ type, dish });
    setConfirmDeleteDish(false);
    setAdminDishDraft(
      dish
        ? {
            name: dish.name,
            description: dish.description,
            image_url: dish.image_url,
            category: dish.category || "עיקריות",
            price: String(dish.price),
          }
        : { name: "", description: "", image_url: "", category: "עיקריות", price: "" }
    );
  };

  const openUserModal = (type, targetUser = null) => {
    setAdminUserModal({ type, user: targetUser });
    setAdminUserDraft(
      targetUser
        ? {
            name: targetUser.name,
            email: targetUser.email,
            password: "",
            ...parseAddress(targetUser.address),
            role: targetUser.role,
            is_club_member: Boolean(targetUser.is_club_member),
            loyalty_points: Number(targetUser.loyalty_points || 0),
            created_at: targetUser.created_at || "",
          }
        : { name: "", email: "", password: "", street: "", city: "", role: "customer", is_club_member: false, loyalty_points: 0, created_at: "" }
    );
  };

  const saveAdminDish = async () => {
    setError("");
    const dishErr = validateDishDraft(adminDishDraft);
    if (dishErr) return setError(dishErr);
    try {
      const body = { ...adminDishDraft, price: Number(adminDishDraft.price) };
      if (adminDishModal.type === "create") {
        await request("/admin/dishes", { method: "POST", token, body });
      } else {
        await request(`/admin/dishes/${adminDishModal.dish.id}`, { method: "PUT", token, body });
      }
      setAdminDishModal({ type: "", dish: null });
      await loadAdmin();
      await loadBase();
    } catch (err) {
      setError(err.message);
    }
  };

  const saveAdminUser = async () => {
    setError("");
    const userErr = validateAdminUserDraft(adminUserDraft, adminUserModal.type);
    if (userErr) return setError(userErr);
    try {
      const address = combineAddress(adminUserDraft.street, adminUserDraft.city);
      const { street: _s, city: _c, ...rest } = adminUserDraft;
      const body = { ...rest, address };
      if (adminUserModal.type === "create") {
        await request("/admin/users", { method: "POST", token, body });
      } else {
        await request(`/admin/users/${adminUserModal.user.id}`, { method: "PUT", token, body });
      }
      setAdminUserModal({ type: "", user: null });
      await loadAdmin();
      await loadBase();
    } catch (err) {
      setError(err.message);
    }
  };

  const logout = () => {
    localStorage.removeItem("token");
    setToken("");
    setUser(null);
    setTab(tabs[0]);
    setAuthMode("login");
    setAuthForm({ name: "", email: "", password: "", city: "", street: "" });
    setOrderStep(1);
    setCart([]);
    setOrderResult(null);
    setPaymentDetails({ cardNumber: "", expiry: "", cvv: "" });
    setCouponCode("");
    setUsePoints(false);
    setNotice("");
    setError("");
  };

  const resetSystemData = async () => {
    try {
      await request("/admin/reset-system", { method: "POST", token });
      setResetConfirmOpen(false);
      logout();
    } catch (err) {
      setError(err.message);
      setResetConfirmOpen(false);
    }
  };

  if (!token || !user) {
    return (
      <div className="auth-wrap" data-testid="auth-screen">
        <div className="auth-hero">
          <h1 className="auth-cn">仙高百味厨房</h1>
          <p className="auth-slogan">Xiān Gāo Bǎi - טעמים מסורתיים מאסיה הרחוקה</p>
        </div>
        <form onSubmit={authSubmit} className="card auth-card">
          <div className="auth-card-header">
            <h2>{authMode === "login" ? "התחברות למערכת" : "פתיחת חשבון חדש"}</h2>
          </div>
          {authMode === "register" && (
            <>
              <FieldLabelWithHelp label="שם מלא" helpText="לפחות 2 תווים." />
              <input className="auth-input" placeholder="שם מלא" value={authForm.name} onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })} />
              <div className="auth-address-row">
                <div>
                  <FieldLabelWithHelp label="עיר" helpText="לפחות 2 תווים." />
                  <input className="auth-input" placeholder="עיר" value={authForm.city} onChange={(e) => setAuthForm({ ...authForm, city: e.target.value })} />
                </div>
                <div>
                  <FieldLabelWithHelp label="רחוב" helpText="לפחות 2 תווים." />
                  <input className="auth-input" placeholder="רחוב" value={authForm.street} onChange={(e) => setAuthForm({ ...authForm, street: e.target.value })} />
                </div>
              </div>
            </>
          )}
          {authMode === "login" ? (
            <label className="field-label">אימייל</label>
          ) : (
            <FieldLabelWithHelp label="אימייל" helpText="אימייל תקין." />
          )}
          <input className="auth-input" type="email" placeholder="אימייל" value={authForm.email} onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })} />
          {authMode === "login" ? (
            <label className="field-label">סיסמה</label>
          ) : (
            <FieldLabelWithHelp label="סיסמה" helpText="לפחות 6 תווים." />
          )}
          <input className="auth-input" placeholder="סיסמה" type="password" value={authForm.password} onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })} />
          <button className="auth-submit" data-testid="auth-submit">{authMode === "login" ? "התחברות" : "הרשמה"}</button>
          <button
            className="auth-switch"
            type="button"
            onClick={() => {
              setError("");
              setNotice("");
              setAuthForm({ name: "", email: "", password: "", city: "", street: "" });
              setAuthMode(authMode === "login" ? "register" : "login");
            }}
          >
            {authMode === "login" ? "עוד אין לך חשבון? מעבר להרשמה" : "כבר יש לך חשבון? מעבר להתחברות"}
          </button>
          {authMode === "login" && (
            <div className="auth-seed-text" data-testid="seed-info">
              <p>משתמש סועד: customer@gmail.com / customer123</p>
              <p>משתמש מארחת: hostess@gmail.com / hostess123</p>
              <p>משתמש מנהל מסעדה: manager@gmail.com / manager123</p>
              <p>משתמש אדמין: admin@gmail.com / admin123</p>
            </div>
          )}
        </form>
        {(notice || error) && (
          <div className={`flash-stack ${flashVisible ? "show" : "hide"}`}>
            {notice && (
              <div className="success">
                <span>{notice}</span>
                <button className="flash-close" onClick={dismissFlash} aria-label="close-notice">✕</button>
              </div>
            )}
            {error && (
              <div className="error">
                <span>{error}</span>
                <button className="flash-close" onClick={dismissFlash} aria-label="close-error">✕</button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="layout" data-testid="app-shell">
      <header className="topbar">
        <div>
          <h1>Xiān Gāo Bǎi Wèi Chúfáng</h1>
          <small className="topbar-meta">
            שלום, {user.name} {user.is_club_member ? "• חבר מועדון" : "• לא חבר מועדון"} •{" "}
            <span className="points-chip">
              נקודות: {Number(user.loyalty_points || 0).toFixed(2)} נק׳
            </span>
            <span className="points-help" tabIndex={0} aria-label="הסבר על חישוב נקודות">
              ?
              <span className="points-help-tooltip">
                על כל ₪1 צוברים נקודה. כל 10 נקודות נותנות ₪1 הנחה.
              </span>
            </span>
          </small>
        </div>
        <div className="topbar-actions">
          <button className="topbar-btn-about" onClick={() => setTab("אודות")}>אודות</button>
          <button className="topbar-btn-reset" onClick={() => setResetConfirmOpen(true)}>איפוס נתונים</button>
          <button className="topbar-btn-logout" onClick={logout}>התנתקות</button>
        </div>
      </header>
      <nav className="tabs" data-testid="main-tabs">
        {allowedTabs.filter((t) => t !== "אודות").map((t) => (
          <button key={t} onClick={() => setTab(t)} className={tab === t ? "active" : ""}>{t}</button>
        ))}
      </nav>
      <main className="content-area">
      {tab === tabs[0] && (
        <section className="card" data-testid="order-screen">
          <h2>הזמן משלוח / איסוף עצמי</h2>
          <div className="order-steps">
            <span className={orderStep >= 1 ? "active" : ""}>1. בחירת מנות</span>
            <span className={orderStep >= 2 ? "active" : ""}>2. סקירת הזמנה</span>
            <span className={orderStep >= 3 ? "active" : ""}>3. תשלום</span>
            <span className={orderStep >= 4 ? "active" : ""}>4. אישור</span>
          </div>

          {orderStep === 1 && (
            <>
              <div className="order-top-row">
                <div className="card order-filter-card">
                  <h3>סינון לפי קטגוריה</h3>
                  <div className="category-pills">
                    {dishCategories.map((category) => (
                      <button
                        key={category}
                        type="button"
                        className={`category-pill ${dishCategoryFilter === category ? "active" : ""}`}
                        onClick={() => setDishCategoryFilter(category)}
                      >
                        {category}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="card order-cart-card">
                  <h3>ההזמנה שלי</h3>
                  <div className="order-cart-items-scroll">
                    {cart.map((item) => (
                      <div key={item.id} className="cart-row cart-row-compact">
                        <div className="cart-main">
                          <strong>{item.name}</strong>
                          <span>x{item.quantity}</span>
                        </div>
                        <div className="cart-controls">
                          <button onClick={() => updateCartQuantity(item.id, item.quantity - 1)}>-</button>
                          <input
                            type="number"
                            min="1"
                            value={item.quantity}
                            onChange={(e) => updateCartQuantity(item.id, e.target.value)}
                          />
                          <button onClick={() => updateCartQuantity(item.id, item.quantity + 1)}>+</button>
                          <button className="btn-danger" onClick={() => setCart((prev) => prev.filter((x) => x.id !== item.id))}>הסר</button>
                        </div>
                      </div>
                    ))}
                    {!cart.length && <p>ההזמנה ריקה כרגע. בחר לפחות מנה אחת כדי להמשיך.</p>}
                  </div>
                  <div className="profile-actions">
                    <button className="btn-success" disabled={!cart.length} onClick={() => setOrderStep(2)}>המשך לסקירת הזמנה</button>
                  </div>
                </div>
              </div>
              <div className="dishes-grid">
                {dishes
                  .filter((dish) => dishCategoryFilter === "הכל" || dish.category === dishCategoryFilter)
                  .map((dish) => (
                  <article className="dish" key={dish.id}>
                    <img src={dish.image_url} alt={dish.name} loading="lazy" decoding="async" />
                    <h3>{dish.name}</h3>
                    <p>{dish.description}</p>
                    <strong>₪{Number(dish.price).toFixed(2)}</strong>
                    <div className="dish-actions">
                      <button data-testid={`add-dish-${dish.id}`} onClick={() => addToCart(dish)}>הוסף להזמנה</button>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}

          {orderStep === 2 && (
            <div className="card">
              <h3>סקירת הזמנה, קופונים והנחות</h3>
              <div className="review-list">
                {cart.map((item) => (
                  <div key={item.id} className="review-item">
                    <div>
                      <strong>{item.name}</strong>
                      <small>x{item.quantity}</small>
                    </div>
                    <strong>₪{(Number(item.price) * Number(item.quantity)).toFixed(2)}</strong>
                  </div>
                ))}
              </div>

              <hr className="review-separator" />

              <p className="review-label">בחר סוג הזמנה:</p>
              <div className="review-controls-row">
                <div className="toggle-group order-type-toggle">
                  <button type="button" className={orderType === "pickup" ? "toggle-btn active" : "toggle-btn"} onClick={() => setOrderType("pickup")}>
                    איסוף עצמי
                  </button>
                  <button type="button" className={orderType === "delivery" ? "toggle-btn active" : "toggle-btn"} onClick={() => setOrderType("delivery")}>
                    משלוח
                  </button>
                </div>
              </div>
              <p className="review-label">שימוש בנקודות:</p>
              <div className="review-controls-row single-row">
                <button
                  type="button"
                  className={usePoints ? "toggle-btn active" : "toggle-btn"}
                  onClick={() => setUsePoints((prev) => !prev)}
                >
                  {usePoints ? "ביטול שימוש בנקודות" : "שימוש בנקודות"} ({Number(user.loyalty_points || 0).toFixed(2)} נק׳)
                </button>
              </div>
              <p className="review-label">יש לך קוד קופון?</p>
              <div className="review-controls-row single-row">
                <div className="coupon-inline">
                  <HelpBadge label="הסבר לשדה קופון" text="רק 15SHEKEL או 10PERCENT." />
                  <input
                    data-testid="coupon-input"
                    placeholder="קוד קופון"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value)}
                  />
                </div>
              </div>
              <div className="auth-seed-text" data-testid="coupon-seed-info">
                <p>קופון לדוגמה: 15SHEKEL — הנחה קבועה ₪15 מהסכום</p>
                <p>קופון לדוגמה: 10PERCENT — הנחה 10% מהביניים</p>
              </div>

              <hr className="review-separator" />

              <div className="review-summary">
              <p>ביניים: ₪{totals.subtotal.toFixed(2)}</p>
              <p>משלוח: ₪{totals.baseDeliveryFee.toFixed(2)}</p>
              <p>הנחת מועדון: ₪{(totals.clubDiscount + totals.deliveryWaiver).toFixed(2)}-</p>
              <p>הנחת קופון: ₪{totals.couponDiscount.toFixed(2)}-</p>
              <p>מימוש נקודות: {totals.pointsUsed.toFixed(2)} נק׳ (₪{totals.pointsDiscount.toFixed(2)}-)</p>
              <h4>סה"כ לתשלום: ₪{totals.final.toFixed(2)}</h4>
              </div>
              <div className="admin-inline-actions">
                <button className="btn-danger" onClick={() => setOrderStep(1)}>חזרה לבחירת מנות</button>
                <button className="btn-success" onClick={() => setOrderStep(3)}>המשך לתשלום</button>
              </div>
            </div>
          )}

          {orderStep === 3 && (
            <div className="card payment-step-card">
              <h3>תשלום</h3>
              <p className="payment-total-line">לתשלום סופי: <strong>₪{totals.final.toFixed(2)}</strong></p>

              <div className="payment-card-shell">
                <div className="payment-card-visual" dir="ltr">
                  <div className="payment-card-top">
                    <div className="payment-card-chip" aria-hidden />
                    <span className="payment-card-contactless" aria-hidden>📶</span>
                  </div>
                  <label className="payment-card-field">
                    <span className="payment-card-label">מספר כרטיס <HelpBadge label="הסבר לשדה מספר כרטיס" text="בדיוק 16 ספרות." /></span>
                    <input
                      className="payment-card-input"
                      value={paymentDetails.cardNumber}
                      onChange={(e) => setPaymentDetails((p) => ({ ...p, cardNumber: formatCardNumberInput(e.target.value) }))}
                      placeholder="0000 0000 0000 0000"
                      autoComplete="off"
                      inputMode="numeric"
                      data-testid="payment-card-number"
                    />
                  </label>
                  <div className="payment-card-bottom-row">
                    <label className="payment-card-field payment-card-field-expiry">
                      <span className="payment-card-label">תוקף <HelpBadge label="הסבר לשדה תוקף" text="פורמט MM/YY." /></span>
                      <input
                        className="payment-card-input"
                        value={paymentDetails.expiry}
                        onChange={(e) => setPaymentDetails((p) => ({ ...p, expiry: formatExpiryInput(e.target.value) }))}
                        placeholder="MM/YY"
                        autoComplete="off"
                        inputMode="numeric"
                        maxLength={5}
                        data-testid="payment-card-expiry"
                      />
                    </label>
                    <label className="payment-card-field payment-card-field-cvv">
                      <span className="payment-card-label">CVV (3 ספרות) <HelpBadge label="הסבר לשדה CVV" text="בדיוק 3 ספרות." /></span>
                      <input
                        className="payment-card-input"
                        value={paymentDetails.cvv}
                        onChange={(e) => setPaymentDetails((p) => ({ ...p, cvv: formatCvvInput(e.target.value) }))}
                        placeholder="•••"
                        autoComplete="off"
                        inputMode="numeric"
                        maxLength={3}
                        data-testid="payment-card-cvv"
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div className="admin-inline-actions payment-card-actions">
                <button className="btn-danger" onClick={() => setOrderStep(2)}>חזרה לסקירה</button>
                <button className="btn-success" data-testid="submit-order" onClick={placeOrder}>שלם והשלם הזמנה</button>
              </div>
            </div>
          )}

          {orderStep === 4 && orderResult && (
            <div className="card order-confirm-screen">
              <h3>אישור הזמנה</h3>
              {orderResult.order_type === "pickup" && (
                <div className="order-confirm-panel">
                  <p className="order-confirm-lead">הזמנת האיסוף נקלטה בהצלחה</p>
                  <p className="order-confirm-body">
                    נא להגיע לאיסוף עצמי במסעדה בשעה <strong>{orderResult.pickup_time}</strong>.
                  </p>
                </div>
              )}
              {orderResult.order_type === "delivery" && (
                <div className="order-confirm-panel">
                  <p className="order-confirm-lead">הזמנת המשלוח נקלטה בהצלחה</p>
                  <p className="order-confirm-body">
                    ההזמנה צפויה להגיע לכתובת <strong>{user.address}</strong>
                    {deliveryEtaText ? (
                      <> בשעה משוערת של <strong>{deliveryEtaText}</strong></>
                    ) : null}
                    .
                  </p>
                </div>
              )}
              <div className="profile-actions">
                <button className="btn-success" onClick={() => setOrderStep(1)}>להזמנה חדשה</button>
              </div>
            </div>
          )}
        </section>
      )}

      {tab === tabs[1] && (
        <section className="card" data-testid="reservation-screen">
          <h2>הזמן מקום</h2>
          <SectionBanner photoId="photo-1517248135467-4c7edcad34c4" alt="אווירת מסעדה" />
          {!myReservation && (
            <p>בחר תאריך ושעה לבחירתך. כל הזמנה מקנה ישיבה של שעה וחצי במסעדה, בהתאם לשעות הפעילות 12:00–24:00.</p>
          )}
          {myReservation ? (
            <div>
              <p>יש לך הזמנה פעילה בתאריך {new Date(myReservation.reservation_date).toLocaleDateString("he-IL")}: {myReservation.slot_start}–{myReservation.slot_end}</p>
              <button onClick={cancelReservation}>בטל הזמנה</button>
            </div>
          ) : (
            <>
              <div className="calendar-wrap">
                <div className="calendar-header">
                  <button
                    type="button"
                    onClick={() => setCalendarMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))}
                  >
                    →
                  </button>
                  <strong>{calendarMonth.toLocaleDateString("he-IL", { month: "long", year: "numeric" })}</strong>
                  <button
                    type="button"
                    onClick={() => setCalendarMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))}
                  >
                    ←
                  </button>
                </div>
                <div className="calendar-grid calendar-weekdays">
                  <span>א׳</span><span>ב׳</span><span>ג׳</span><span>ד׳</span><span>ה׳</span><span>ו׳</span><span>ש׳</span>
                </div>
                <div className="calendar-grid">
                  {calendarDays.map((day, idx) => {
                    if (!day) return <span key={`empty-${idx}`} className="calendar-empty" />;
                    const key = toDateKey(day);
                    const isPast = key < todayKey;
                    const isSelected = key === reservationDate;
                    return (
                      <button
                        key={key}
                        type="button"
                        className={`calendar-day ${isSelected ? "selected" : ""}`}
                        disabled={isPast}
                        onClick={() => setReservationDate(key)}
                      >
                        {day.getDate()}
                      </button>
                    );
                  })}
                </div>
              </div>
              {!reservationDate ? (
                <p>נא לבחור תאריך כדי לראות שעות זמינות.</p>
              ) : (
                <>
                  <p>נא לבחור שעה מהרשימה.</p>
                  <div className="slot-grid">
                    {slots.map((slot) => (
                      <button
                        key={`${slot.slot_start}-${slot.slot_end}`}
                        disabled={slot.is_taken}
                        onClick={() => openReservationConfirm(slot)}
                      >
                        {slot.slot_start}–{slot.slot_end} {slot.is_taken ? "(תפוס)" : ""}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </section>
      )}

      {tab === tabs[2] && (
        <section className="card" data-testid="hostess-screen">
          <h2>ניהול הזמנות</h2>
          <SectionBanner photoId="photo-1414235077428-338989a2e8c0" alt="ניהול הזמנות ואירוח" />
          <div className="admin-user-form-grid hostess-form-grid">
            <div>
              <FieldLabelWithHelp label="שם האורח" helpText="לפחות 2 תווים." />
              <input
                value={hostessDraft.guest_name}
                onChange={(e) => setHostessDraft({ ...hostessDraft, guest_name: e.target.value })}
                placeholder="שם מלא"
              />
            </div>
            <div>
              <FieldLabelWithHelp label="טלפון" helpText="בדיוק 10 ספרות." />
              <input
                value={hostessDraft.guest_phone}
                onChange={(e) => setHostessDraft({ ...hostessDraft, guest_phone: e.target.value })}
                placeholder="050-0000000"
                inputMode="numeric"
              />
            </div>
            <div>
              <FieldLabelWithHelp label="תאריך" helpText="תאריך עתידי בלבד." />
              <input
                type="date"
                value={hostessDraft.reservation_date}
                onChange={(e) => setHostessDraft({ ...hostessDraft, reservation_date: e.target.value })}
              />
            </div>
            <div>
              <FieldLabelWithHelp label="סלוט שעה" helpText="לבחור מהרשימה." />
              <select
                value={hostessDraft.slot_start && hostessDraft.slot_end ? `${hostessDraft.slot_start}-${hostessDraft.slot_end}` : ""}
                onChange={(e) => {
                  const [slot_start, slot_end] = e.target.value.split("-");
                  setHostessDraft({ ...hostessDraft, slot_start, slot_end });
                }}
              >
                <option value="">בחר סלוט</option>
                {hostessSlots.map(([start, end]) => (
                  <option key={`${start}-${end}`} value={`${start}-${end}`}>
                    {start}-{end}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="profile-actions">
            <button className="btn-success" onClick={createHostessReservation}>הזמן מקום עבור אורח</button>
          </div>
          <h3>הזמנות שולחן קיימות</h3>
          {!hostessReservations.user_reservations.length && !hostessReservations.hostess_reservations.length ? (
            <p>אין כרגע הזמנות שולחן פעילות.</p>
          ) : (
            <div className="admin-club-list">
              {hostessReservations.user_reservations.map((r) => (
                <article key={`u-${r.id}`} className="admin-club-card">
                  <h4>לקוח: {r.name}</h4>
                  <p>אימייל: {r.email}</p>
                  <p>כתובת: {r.address}</p>
                  <p>תאריך: {new Date(r.reservation_date).toLocaleDateString("he-IL")} | שעה: {r.slot_start}-{r.slot_end}</p>
                  <div className="admin-inline-actions">
                    <button className="btn-danger" onClick={() => cancelManagedReservation("user", r.id)}>בטל תור</button>
                  </div>
                </article>
              ))}
              {hostessReservations.hostess_reservations.map((r) => (
                <article key={`h-${r.id}`} className="admin-club-card">
                  <h4>אורח: {r.guest_name}</h4>
                  <p>טלפון: {r.guest_phone}</p>
                  <p>נוצר ע״י: {r.created_by_name}</p>
                  <p>תאריך: {new Date(r.reservation_date).toLocaleDateString("he-IL")} | שעה: {r.slot_start}-{r.slot_end}</p>
                  <div className="admin-inline-actions">
                    <button className="btn-danger" onClick={() => cancelManagedReservation("hostess", r.id)}>בטל תור</button>
                  </div>
                </article>
              ))}
            </div>
          )}
          <h3>כל ההזמנות למסעדה</h3>
          {!hostessOrders.length ? (
            <p>אין עדיין הזמנות אוכל להצגה.</p>
          ) : (
            <div className="admin-club-list">
              {hostessOrders.map((o) => (
                <article key={o.id} className="history-order">
                  <h4>{new Date(o.created_at).toLocaleString("he-IL")} - {o.order_type === "delivery" ? "משלוח" : "איסוף עצמי"}</h4>
                  <p>לקוח: {o.customer_name} | {o.customer_email}</p>
                  <p>כתובת: {o.customer_address}</p>
                  <p>סכום סופי: ₪{Number(o.final_price).toFixed(2)}</p>
                  {o.items.map((item) => <div key={item.id}>{item.dish_name} x{item.quantity}</div>)}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === tabs[3] && (
        <section className="card" data-testid="club-screen">
          <h2>הצטרפות למועדון</h2>
          <SectionBanner photoId="photo-1521017432531-fbd92d768814" alt="מועדון לקוחות" />
          <div className="club-benefits">
            <h4>הטבות מועדון לקוחות</h4>
            <p>• 10% הנחה קבועה על הזמנות אוכל</p>
            <p>• משלוח חינם לכל הזמנה</p>
            <p>• עדיפות בהטבות עתידיות של המסעדה</p>
          </div>
          {user.is_club_member ? (
            <p>כבר הצטרפת למועדון הלקוחות ואתה נהנה מהטבות פעילות.</p>
          ) : myClubRequest ? (
            <p>
              {myClubRequest.status === "pending" && "בקשה ממתינה"}
              {myClubRequest.status === "approved" && "הבקשה אושרה"}
              {myClubRequest.status === "rejected" && "הבקשה נדחתה"}
            </p>
          ) : (
            <>
              <FieldLabelWithHelp label="סיבת הצטרפות" helpText="לפחות 10 תווים." />
              <textarea value={clubReason} onChange={(e) => setClubReason(e.target.value)} placeholder="למה תרצה להצטרף?" />
              <button onClick={requestClub}>שלח בקשה</button>
            </>
          )}
        </section>
      )}

      {tab === tabs[4] && (
        <section className="card" data-testid="profile-screen">
          <h2>ניהול משתמש</h2>
          <SectionBanner photoId="photo-1556740749-887f6717d7e4" alt="ניהול משתמש" />
          <div className="profile-info-grid">
            <div className="profile-field">
              <FieldLabelWithHelp label="שם מלא" helpText="לפחות 2 תווים." />
              <input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} />
            </div>
            <div className="profile-field">
              <label className="field-label">אימייל (לא ניתן לשינוי)</label>
              <input value={user.email} readOnly />
            </div>
            <div className="profile-field">
              <FieldLabelWithHelp label="עיר" helpText="לפחות 2 תווים." />
              <input value={profile.city} onChange={(e) => setProfile({ ...profile, city: e.target.value })} placeholder="עיר" />
            </div>
            <div className="profile-field">
              <FieldLabelWithHelp label="רחוב" helpText="לפחות 2 תווים." />
              <input value={profile.street} onChange={(e) => setProfile({ ...profile, street: e.target.value })} placeholder="רחוב ומספר" />
            </div>
          </div>
          <div className="profile-meta-card">
            <p><strong>סוג משתמש:</strong> {roleLabel(user.role)}</p>
            <p><strong>סטטוס מועדון:</strong> {user.is_club_member ? "חבר מועדון" : "לא חבר מועדון"}</p>
            <p><strong>נקודות זמינות:</strong> {Number(user.loyalty_points || 0).toFixed(2)} נק׳</p>
          </div>
          <div className="profile-actions">
            <button className="btn-success" onClick={saveProfile}>שמור פרטים</button>
          </div>
        </section>
      )}

      {tab === tabs[5] && (
        <section className="card" data-testid="admin-screen">
          <h2>מסך מנהלים</h2>
          <SectionBanner photoId="photo-1454165804606-c3d57bc86b40" alt="ניהול ופיקוח על המסעדה" />
          {!["admin", "restaurant_manager"].includes(user.role) ? <p>גישה למסך זה מותרת לצוות ניהול בלבד.</p> : (
            <>
              <div className="admin-buttons">
                <button onClick={() => setAdminPanel("dishes")}>ניהול מנות</button>
                <button onClick={() => setAdminPanel("users")}>ניהול משתמשים</button>
                <button onClick={() => setAdminPanel("clubs")}>אישור בקשות מועדון</button>
              </div>
              {adminPanel && (
                <div className="modal admin-panel-wrap">
                  <div className="admin-panel-header">
                    <h3>
                      {adminPanel === "dishes" && "ניהול מנות"}
                      {adminPanel === "users" && "ניהול משתמשים"}
                      {adminPanel === "clubs" && "אישור בקשות מועדון"}
                    </h3>
                  </div>
                  {adminPanel === "dishes" && (
                    <>
                      <div className="admin-panel-toolbar">
                        <input
                          type="search"
                          className="admin-panel-search"
                          placeholder="חיפוש לפי שם מנה, תיאור או קטגוריה"
                          value={adminDishSearch}
                          onChange={(e) => setAdminDishSearch(e.target.value)}
                          aria-label="חיפוש מנה"
                          data-testid="admin-dish-search"
                        />
                        <button type="button" className="admin-primary-btn" onClick={() => openDishModal("create")}>הוספת מנה</button>
                      </div>
                      {!filteredAdminDishes.length ? (
                        <p className="admin-empty">{adminDishSearch.trim() ? "לא נמצאו מנות התואמות לחיפוש." : "אין מנות להצגה."}</p>
                      ) : (
                        <div className="admin-dish-grid">
                          {filteredAdminDishes.map((d) => (
                            <button key={d.id} type="button" className="admin-dish-card" onClick={() => openDishModal("edit", d)}>
                              <div className="admin-dish-bg" style={{ backgroundImage: `url(${d.image_url})` }} />
                              <div className="admin-dish-overlay" />
                              <div className="admin-dish-content">
                                <h4>{d.name}</h4>
                                <p>{d.description}</p>
                                <strong>₪{Number(d.price).toFixed(2)}</strong>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                  {adminPanel === "users" && (
                    <>
                      <div className="admin-panel-toolbar">
                        <input
                          type="search"
                          className="admin-panel-search"
                          placeholder="חיפוש לפי שם, אימייל, כתובת או תפקיד"
                          value={adminUserSearch}
                          onChange={(e) => setAdminUserSearch(e.target.value)}
                          aria-label="חיפוש משתמש"
                          data-testid="admin-user-search"
                        />
                        <button type="button" className="admin-primary-btn" onClick={() => openUserModal("create")}>הוספת משתמש</button>
                      </div>
                      {!filteredAdminUsers.length ? (
                        <p className="admin-empty">{adminUserSearch.trim() ? "לא נמצאו משתמשים התואמים לחיפוש." : "אין משתמשים להצגה."}</p>
                      ) : (
                        <div className="admin-users-table">
                          <div className="admin-users-head">
                            <span>שם</span><span>אימייל</span><span>תפקיד</span><span>נקודות</span><span>סטטוס מועדון</span>
                          </div>
                          {filteredAdminUsers.map((u) => (
                            <button key={u.id} type="button" className="admin-users-row" onClick={() => openUserModal("edit", u)}>
                              <span>{u.name}</span>
                              <span>{u.email}</span>
                              <span>{roleLabel(u.role)}</span>
                              <span>{Number(u.loyalty_points || 0).toFixed(2)} נק׳</span>
                              <span>{u.is_club_member ? "חבר" : "לא חבר"}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                  {adminPanel === "clubs" && (
                    <div className="admin-club-list">
                      {!adminClubRequests.length && (
                        <p className="admin-empty">אין כרגע בקשות מועדון פתוחות.</p>
                      )}
                      {adminClubRequests.map((r) => (
                        <article key={r.id} className="admin-club-card">
                          <h4>{r.name}</h4>
                          <p>{r.reason}</p>
                          {r.status !== "pending" && <small>סטטוס: {r.status}</small>}
                          {r.status === "pending" && (
                            <div className="admin-inline-actions">
                              <button onClick={async () => { await request(`/admin/club-requests/${r.id}`, { method: "PUT", token, body: { status: "approved" } }); await loadAdmin(); await loadBase(); }}>אשר</button>
                              <button onClick={async () => { await request(`/admin/club-requests/${r.id}`, { method: "PUT", token, body: { status: "rejected" } }); await loadAdmin(); }}>דחה</button>
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {adminDishModal.type && (
                <div className="admin-overlay" onClick={() => { setAdminDishModal({ type: "", dish: null }); setConfirmDeleteDish(false); }}>
                  <div className="admin-dialog" onClick={(e) => e.stopPropagation()}>
                    <button className="admin-dialog-close" onClick={() => { setAdminDishModal({ type: "", dish: null }); setConfirmDeleteDish(false); }}>✕</button>
                    <h3>
                      {adminDishModal.type === "create" ? "הוספת מנה חדשה" : "עריכת מנה"}
                    </h3>
                    <FieldLabelWithHelp label="שם המנה" helpText="לפחות 2 תווים." />
                    <input value={adminDishDraft.name} onChange={(e) => setAdminDishDraft({ ...adminDishDraft, name: e.target.value })} />
                    <FieldLabelWithHelp label="תיאור המנה" helpText="לפחות 5 תווים." />
                    <textarea value={adminDishDraft.description} onChange={(e) => setAdminDishDraft({ ...adminDishDraft, description: e.target.value })} />
                    <FieldLabelWithHelp label="קטגוריה" helpText="לבחור קטגוריה מהרשימה." />
                    <select value={adminDishDraft.category} onChange={(e) => setAdminDishDraft({ ...adminDishDraft, category: e.target.value })}>
                      {dishCategories.filter((x) => x !== "הכל").map((category) => (
                        <option key={category} value={category}>{category}</option>
                      ))}
                    </select>
                    <FieldLabelWithHelp label="מחיר" helpText="מספר גדול מ-0." />
                    <input type="number" value={adminDishDraft.price} onChange={(e) => setAdminDishDraft({ ...adminDishDraft, price: e.target.value })} />
                    <FieldLabelWithHelp label="קישור לתמונה" helpText="קישור תקין שמתחיל ב-http/https." />
                    <input value={adminDishDraft.image_url} onChange={(e) => setAdminDishDraft({ ...adminDishDraft, image_url: e.target.value })} />
                    <div className="admin-inline-actions admin-inline-actions-between">
                      {adminDishModal.type === "edit" ? (
                        <button className="btn-danger" onClick={() => setConfirmDeleteDish(true)}>מחק מנה</button>
                      ) : <span />}
                      <button className="btn-success" onClick={saveAdminDish}>{adminDishModal.type === "create" ? "הוסף מנה" : "שמור שינויים"}</button>
                    </div>
                  </div>
                </div>
              )}

              {confirmDeleteDish && adminDishModal.type === "edit" && (
                <div className="admin-overlay" onClick={() => setConfirmDeleteDish(false)}>
                  <div className="admin-dialog reset-dialog" onClick={(e) => e.stopPropagation()}>
                    <h3>אישור מחיקת מנה</h3>
                    <p>בטוח שברצונך למחוק את המנה? פעולה זו בלתי הפיכה.</p>
                    <div className="admin-inline-actions">
                      <button className="btn-danger" onClick={() => setConfirmDeleteDish(false)}>ביטול</button>
                      <button className="btn-success" onClick={async () => {
                        await request(`/admin/dishes/${adminDishModal.dish.id}`, { method: "DELETE", token });
                        setAdminDishModal({ type: "", dish: null });
                        setConfirmDeleteDish(false);
                        await loadAdmin();
                        await loadBase();
                      }}>אשר מחיקה</button>
                    </div>
                  </div>
                </div>
              )}

              {adminUserModal.type && (
                <div className="admin-overlay" onClick={() => setAdminUserModal({ type: "", user: null })}>
                  <div className="admin-dialog admin-user-dialog" onClick={(e) => e.stopPropagation()}>
                    <button className="admin-dialog-close" onClick={() => setAdminUserModal({ type: "", user: null })}>✕</button>
                    <h3>
                      {adminUserModal.type === "create" ? "הוספת משתמש חדש" : "עריכת משתמש"}
                    </h3>
                    <div className="admin-user-form-grid">
                      <div>
                        <FieldLabelWithHelp label="שם מלא" helpText="לפחות 2 תווים." />
                        <input value={adminUserDraft.name} onChange={(e) => setAdminUserDraft({ ...adminUserDraft, name: e.target.value })} />
                      </div>
                      <div>
                        <FieldLabelWithHelp
                          label={`אימייל ${adminUserModal.type === "edit" ? "(לא ניתן לשינוי)" : ""}`}
                          helpText={adminUserModal.type === "create" ? "אימייל תקין." : "אי אפשר לשנות אימייל."}
                        />
                        <input
                          value={adminUserDraft.email}
                          readOnly={adminUserModal.type === "edit"}
                          onChange={(e) => setAdminUserDraft({ ...adminUserDraft, email: e.target.value })}
                        />
                      </div>
                    </div>
                    <FieldLabelWithHelp
                      label={adminUserModal.type === "create" ? "סיסמה" : "סיסמה חדשה (אופציונלי)"}
                      helpText={adminUserModal.type === "create" ? "לפחות 6 תווים." : "אם משנים סיסמה: לפחות 6 תווים."}
                    />
                    <input value={adminUserDraft.password} onChange={(e) => setAdminUserDraft({ ...adminUserDraft, password: e.target.value })} />
                    <label className="field-label">כתובת</label>
                    <div className="auth-address-row admin-user-address-row">
                      <div>
                        <FieldLabelWithHelp label="עיר" helpText="לפחות 2 תווים." />
                        <input
                          className="auth-input"
                          placeholder="עיר"
                          value={adminUserDraft.city}
                          onChange={(e) => setAdminUserDraft({ ...adminUserDraft, city: e.target.value })}
                        />
                      </div>
                      <div>
                        <FieldLabelWithHelp label="רחוב" helpText="לפחות 2 תווים." />
                        <input
                          className="auth-input"
                          placeholder="רחוב"
                          value={adminUserDraft.street}
                          onChange={(e) => setAdminUserDraft({ ...adminUserDraft, street: e.target.value })}
                        />
                      </div>
                    </div>
                    <label className="field-label">סוג הרשאה</label>
                    <div className="toggle-group">
                      <button type="button" className={adminUserDraft.role === "customer" ? "toggle-btn active" : "toggle-btn"} onClick={() => setAdminUserDraft({ ...adminUserDraft, role: "customer" })}>לקוח</button>
                      <button type="button" className={adminUserDraft.role === "admin" ? "toggle-btn active" : "toggle-btn"} onClick={() => setAdminUserDraft({ ...adminUserDraft, role: "admin" })}>אדמין</button>
                      <button type="button" className={adminUserDraft.role === "restaurant_manager" ? "toggle-btn active" : "toggle-btn"} onClick={() => setAdminUserDraft({ ...adminUserDraft, role: "restaurant_manager" })}>מנהל מסעדה</button>
                      <button type="button" className={adminUserDraft.role === "hostess" ? "toggle-btn active" : "toggle-btn"} onClick={() => setAdminUserDraft({ ...adminUserDraft, role: "hostess" })}>מארחת</button>
                    </div>
                    <label className="field-label">סטטוס מועדון</label>
                    <div className="toggle-group">
                      <button type="button" className={!adminUserDraft.is_club_member ? "toggle-btn active" : "toggle-btn"} onClick={() => setAdminUserDraft({ ...adminUserDraft, is_club_member: false })}>לא חבר</button>
                      <button type="button" className={adminUserDraft.is_club_member ? "toggle-btn active" : "toggle-btn"} onClick={() => setAdminUserDraft({ ...adminUserDraft, is_club_member: true })}>חבר מועדון</button>
                    </div>
                    <FieldLabelWithHelp label="נקודות" helpText="מספר 0 ומעלה." />
                    <input type="number" value={adminUserDraft.loyalty_points} onChange={(e) => setAdminUserDraft({ ...adminUserDraft, loyalty_points: Number(e.target.value) })} />
                    <div className="admin-inline-actions">
                      {adminUserModal.type === "edit" && (
                        <button className="btn-danger" onClick={async () => {
                            await request(`/admin/users/${adminUserModal.user.id}`, { method: "DELETE", token });
                            setAdminUserModal({ type: "", user: null });
                            await loadAdmin();
                          }}>מחק משתמש</button>
                      )}
                      <button className="btn-success" onClick={saveAdminUser}>{adminUserModal.type === "create" ? "הוסף משתמש" : "שמור שינויים"}</button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {tab === tabs[6] && (
        <section className="card" data-testid="history-screen">
          <h2>הזמנות קודמות</h2>
          <SectionBanner photoId="photo-1552566626-52f8b828add9" alt="הזמנות קודמות" />
          {!history.length ? (
            <p>עדיין אין לך הזמנות קודמות. כשההזמנה הראשונה תתבצע, היא תופיע כאן.</p>
          ) : (
            history.map((o) => (
              <article key={o.id} className="history-order">
                <h4>{new Date(o.created_at).toLocaleString("he-IL")} - {o.order_type === "delivery" ? "משלוח" : "איסוף"}</h4>
                {o.items.map((item) => <div key={item.id}>{item.dish_name} x{item.quantity}</div>)}
                <strong>מחיר סופי: ₪{Number(o.final_price).toFixed(2)}</strong>
              </article>
            ))
          )}
        </section>
      )}

      {tab === tabs[7] && (
        <section className="card" data-testid="about-screen">
          <h2>אודות</h2>
          <SectionBanner photoId="photo-1555396273-367ea4eb4db5" alt="מסעדה סינית" />
          <div className="about-story">
            <p className="about-lead">הפנינה של המרכז, הטעם שמחליט בשבילך - ואין דרך חזרה לאוכל רגיל.</p>
            <p>כאן, בלב רמת גן, נולדים טעמים מופלאים שמתפזרים בחלל כמו שמועה טובה על משהו שאסור לפספס.</p>
            <p>אנחנו לא רק מסעדה אסייתית. אנחנו מסע, חוויה, רגע כזה שאתה עוצר ואומר לעצמך: "וואו, זה באמת קורה לי עכשיו?"</p>
            <p>ממגוון מנות אסייתיות ועד הפתעות שמגיעות מעבר לאופק, <strong>Xiān Gāo Bǎi Wèi Chúfáng</strong> מזמינה אותך להרגיש איך כל ביס הופך לסיפור שאי אפשר לשמור רק לעצמך.</p>
            <p className="about-address">כתובת: רחוב סמטת מנשה 6, רמת גן</p>
          </div>
        </section>
      )}
      </main>
      {(notice || error) && (
        <div className={`flash-stack ${flashVisible ? "show" : "hide"}`}>
          {notice && (
            <div className="success">
              <span>{notice}</span>
              <button className="flash-close" onClick={dismissFlash} aria-label="close-notice">✕</button>
            </div>
          )}
          {error && (
            <div className="error">
              <span>{error}</span>
              <button className="flash-close" onClick={dismissFlash} aria-label="close-error">✕</button>
            </div>
          )}
        </div>
      )}

      {reservationConfirmOpen && pendingReservationSlot && (
        <div className="admin-overlay" onClick={() => { setReservationConfirmOpen(false); setPendingReservationSlot(null); }}>
          <div className="admin-dialog reset-dialog" onClick={(e) => e.stopPropagation()}>
            <button className="admin-dialog-close" onClick={() => { setReservationConfirmOpen(false); setPendingReservationSlot(null); }}>✕</button>
            <h3>אישור הזמנת שולחן</h3>
            <p>
              האם להזמין שולחן בתאריך {new Date(reservationDate).toLocaleDateString("he-IL")}
              {" "}בשעה {pendingReservationSlot.slot_start}–{pendingReservationSlot.slot_end}?
            </p>
            <div className="admin-inline-actions">
              <button className="btn-danger" onClick={() => { setReservationConfirmOpen(false); setPendingReservationSlot(null); }}>ביטול</button>
              <button className="btn-success" onClick={confirmReservationBooking}>כן, הזמן שולחן</button>
            </div>
          </div>
        </div>
      )}

      {resetConfirmOpen && (
        <div className="admin-overlay" onClick={() => setResetConfirmOpen(false)}>
          <div className="admin-dialog reset-dialog" onClick={(e) => e.stopPropagation()}>
            <button className="admin-dialog-close" onClick={() => setResetConfirmOpen(false)}>✕</button>
            <h3>אישור איפוס המערכת</h3>
            <p>
              האיפוס מוחק את כל ההזמנות, את בקשות ההצטרפות למועדון ואת הזמנות השולחן; מוחק משתמשים
              ומנות שהוספת בעצמך; משאיר רק את חשבונות ההדגמה (לקוח, אדמין, מנהל מסעדה ומארחת); ומחזיר את תפריט המסעדה
              הרשמי למצב ההתחלה — כמו בהפעלה ראשונה של המערכת אחרי ההתקנה.
            </p>
            <div className="admin-inline-actions">
              <button className="btn-danger" onClick={() => setResetConfirmOpen(false)}>ביטול</button>
              <button className="btn-success" onClick={resetSystemData}>כן, אפס מערכת</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
