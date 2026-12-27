package emu;

import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Properties;

/**
 * The car around the unit: what its control units would tell about speed, fuel, doors, tyres and settings. One set of values, "vehicle <name>=<value> ...",
 * told to the HMI's Car pages and, as "[car] vehicle name=value ..." lines, to the window for the cluster. "vehicle off" in car.properties (vehicle=off) leaves it out.
 * While the car drives, distance, fuel, consumption and temperatures follow from the speed. A switch the driver changes on the unit is confirmed as the car would do it.
 */
final class Vehicle implements Runnable {
    private final Car car; private final boolean on;
    // the values and their names in the "vehicle" line; doors: bits 1 driver, 2 passenger, 4 rear left, 8 rear right, 16 boot, 32 bonnet
    static final String[] NAMES = { "speed", "fuel", "outside", "coolant", "oil", "odometer", "doors", "lights", "washer", "tyre", "profile", "consumption", "service", "tank" };
    private final double[] v = { 0, 72, 8.5, 90, 92, 128456, 0, 0, 0, 0, 2, 7.8, 12300, 55 };
    private double now, tripKm = 23.4, tripMin = 31, tripL = 1.9, longKm = 1874, longMin = 2110, longL = 146;
    /** What the driver set on the unit: "Service.updateX" to the values. */
    private final HashMap set = new HashMap(), values = new HashMap();

    Vehicle(Car c, Properties p) {
        car = c; on = !"off".equals(p.getProperty("vehicle")); if (!on) return;
        for (int k = 0; k < NAMES.length; k++) { String s = p.getProperty("vehicle." + NAMES[k]); if (s != null) v[k] = Double.parseDouble(s); }
        fill(); Thread t = new Thread(this, "emu-vehicle"); t.setDaemon(true); t.start();
    }

    private double get(String n) { for (int k = 0; k < NAMES.length; k++) if (NAMES[k].equals(n)) return v[k]; return 0; }
    private void put(String n, double d) { for (int k = 0; k < NAMES.length; k++) if (NAMES[k].equals(n)) v[k] = d; }

    /** "vehicle speed=50 fuel=20", "vehicle" alone only tells the values. */
    boolean act(String w, String r) {
        if (!on || !w.equals("vehicle")) return false;
        String[] p = Car.words(r);
        synchronized (this) { for (int k = 0; k < p.length; k++) { int e = p[k].indexOf('='); if (e > 0) try { put(p[k].substring(0, e), Double.parseDouble(p[k].substring(e + 1))); } catch (NumberFormatException x) { Car.say("vehicle: " + p[k] + "?"); } } }
        change(true); return true;
    }

    /** Recomputes everything and tells the HMI what is new. */
    private void change(boolean tell) {
        HashMap was; synchronized (this) { was = new HashMap(values); fill(); }
        for (Iterator i = values.keySet().iterator(); i.hasNext();) { String k = (String) i.next(); if (values.get(k).equals(was.get(k)) || set.containsKey(k)) continue; int d = k.indexOf('.'); Car.Service s = car.live(k.substring(0, d) + "/0"); if (s != null) s.now(k.substring(d + 1)); }
        if (tell) tell();
    }
    private void tell() { StringBuffer b = new StringBuffer("vehicle"); for (int k = 0; k < NAMES.length; k++) b.append(' ').append(NAMES[k]).append('=').append(round(v[k], 1)); Car.say(b.toString()); }

    public void run() {
        int n = 0; long last = System.currentTimeMillis();
        for (;;) {
            try { Thread.sleep(1000); } catch (InterruptedException e) { return; }
            long t = System.currentTimeMillis(); double s = Math.min(5, (t - last) / 1000.0); last = t; double kmh = get("speed"); boolean go = kmh > 0;
            synchronized (this) {
                now = go ? 3.2 + 90 / Math.max(15, kmh) + kmh * kmh / 5200 : 0; double km = kmh * s / 3600, l = go ? km * now / 100 : 0;   // litres per 100 km
                if (go) { put("odometer", get("odometer") + km); put("fuel", Math.max(0, get("fuel") - l / get("tank") * 100)); put("service", Math.max(0, get("service") - km)); tripKm += km; longKm += km; tripL += l; longL += l; tripMin += s / 60; longMin += s / 60; }
            }
            if (go && ++n % 2 == 0) change(n % 4 == 0);
        }
    }

    private static double round(double d, int n) { double f = n == 0 ? 1 : 10; return Math.round(d * f) / f; }
    private static String i(double d) { return String.valueOf(Math.round(d)); }
    private void out(String s, String u, String t) { values.put(s + ".update" + u, t); }

    private void fill() {
        double kmh = get("speed"), fuel = get("fuel"), avg = longL / longKm * 100; int doors = (int) get("doors"), tyre = (int) get("tyre"); String K = "DSICarKombi";
        // ---- driving data: which pages the car has, then their values (state 1 = valid)
        out(K, "BCViewOptions", "BCViewOptions{currentConsumption1 currentRange1 totalDistance shortTermAverageConsumption1 shortTermGeneral longTermAverageConsumption1 longTermGeneral cycleAverageConsumption1 cycleGeneral "
            + "vZADisplay lifeTipsDisplay consumerDisplay tankLevel1 menue1Config menue2Config menue3Config resetMenue1 resetMenue2 resetMenue3 oilTemperature digitalSpeed stopwatch speedWarning gearRecommendation indications outsideTemperature "
            + "bcSetFactoryDefault vehicleStateList oilTemperatureValue coolantTemperature;configuration=BCConfiguration{primaryEngineType=1;fisAdditionalConfiguration=BCFISAdditionalConfiguration{fis1 fis2 fis3 oilTemp digitalSpeed speedWarning}}},1");
        String menu = "BCMenueConfiguration{cruisingRange averageConsumption currentConsumption averageSpeed drivingTime drivenDistance menueDisplay},1";
        for (int k = 1; k < 4; k++) out(K, "BCMenue" + k + "Config", menu);
        out(K, "BCCurrentConsumption1", kmh > 0 ? "CarBCConsumption(1," + round(now, 1) + ",0),1" : "CarBCConsumption(1,0.7,2),1");
        out(K, "BCCurrentRange1", "CarBCCurrentRange(1," + i(fuel / 100 * get("tank") / avg * 100) + ",0),1");
        out(K, "BCTotalDistance", "CarBCDistance(1," + i(get("odometer")) + ",0),1");
        trip(K, "ShortTerm", tripKm, tripMin, tripL); trip(K, "LongTerm", longKm, longMin, longL); trip(K, "Cycle", tripKm + 312, tripMin + 260, tripL + 24);
        out(K, "BCTankLevel1", "BCTankLevel(1," + i(fuel) + "),1");
        out(K, "BCOutsideTemperature", "CarBCTemperature(1," + get("outside") + ",0),1"); out(K, "BCCoolantTemperature", "CarBCTemperature(1," + get("coolant") + ",0),1"); out(K, "BCOilTemperatureValue", "CarBCTemperature(1," + get("oil") + ",0),1");
        out(K, "BCIndications", "BCIndications(" + (get("washer") > 0) + ",false," + (tyre > 0) + "," + (fuel < 12) + "),1");
        out(K, "BCDigitalSpeed", "true,1"); out(K, "BCGearRecommendation", "true,1"); out(K, "BCOilTemperature", "true,1"); out(K, "BCSpeedWarning", "BCSpeedWarningSettings(false,130,0),1");
        // ---- service: 2 = due in
        out(K, "SIAViewOptions", "SIAViewOptions{oilInspection serviceData reset},1");
        out(K, "SIAServiceData", "SIAServiceData(2," + i(get("service")) + ",0,2,287),1"); out(K, "SIAOilInspection", "SIAOilInspection(2," + i(get("service")) + ",0,2,287),1");
        // ---- general states
        String G = "DSIGeneralVehicleStates"; out(G, "TankInfo", "TankInfo(" + (fuel < 12) + ",true,false),1"); out(G, "VehicleStandstill", (kmh == 0) + ",1"); out(G, "DimmedHeadlight", (get("lights") > 0) + ",1");
        // ---- doors, windows, tyres, wipers, mirrors
        String C = "DSICarComfort"; StringBuffer d = new StringBuffer("DoorLockingLockStatus(0"); int[] order = { 1, 2, 8, 4, 32, 16 }; for (int k = 0; k < 6; k++) d.append((doors & order[k]) != 0 ? ",1" : ",0");
        out(C, "DoorLockingViewOptions", "DoorLockingViewOptions{message lockStatus windowStatus unlockingMode autoLock clBootLock mirrorProtection lockingConfirmation comfortOpen rainClosing autoUnlock doorLockingSetFactoryDefault;configuration=DoorLockingConfiguration{numberOfDoors=4;numberOfWindows=4}},1");
        out(C, "DoorLockingLockStatus", d + ",0,false),1"); out(C, "DoorLockingComfortOpenSettings", "DoorLockingComfortOpenSettings(true,true,true,true,false,false),1"); out(C, "DoorLockingAutoLock", "1,1"); out(C, "DoorLockingAutoUnlock", "true,1");
        out(C, "RDKViewOptions", "RDKViewOptions{tireDisplay pressureChanged systemOnOff setFactoryDefault;configuration=RDKConfiguration{systemType=0}},1"); out(C, "RDKSystemOnOff", "true,1");
        StringBuffer t = new StringBuffer("RDKTireDisplayData(RDKWheelStates("); for (int k = 0; k < 4; k++) t.append((tyre & 1 << k) != 0 ? "2," : "0,");
        out(C, "RDKTireDisplay", t + "1," + (tyre > 0 ? 2 : 0) + "),RDKWheelPressures(0,24,24,22,22,0),RDKWheelPressures(0,24,24,22,22,0),RDKWheelTemperatures(0,18,18,17,17,0)),1");
        out(C, "WiperViewOptions", "WiperViewOptions{wiperRainSensorOnOff wiperRearWiping wiperWinterPosition wiperServicePosition wiperSetFactoryDefault},1"); out(C, "WiperRainSensorOnOff", "true,1"); out(C, "WiperRearWiping", "true,1");
        out(C, "MirrorViewOptions", "MirrorViewOptions{mirrorLowering mirrorSyncAdjust mirrorFolding mirrorSetFactoryDefault},1"); out(C, "MirrorFolding", "true,1");
        out(C, "BrakeViewOptions", "BrakeViewOptions{brakeEscMode;configuration=BrakeConfiguration{escSport escTcsOff escOff}},1");
        // ---- lights
        String L = "DSICarLight"; out(L, "ExtLightViewOptions", "ExtLightViewOptions{comingHome leavingHome switchOnSensitivity dayLight touristLight motorwayBlinking extLightSetFactoryDefault},1");
        out(L, "ExtLightComingHome", "TimeState(15,true),1"); out(L, "ExtLightLeavingHome", "TimeState(15,true),1"); out(L, "ExtLightDaylight", "true,1"); out(L, "ExtLightMotorwayBlinking", "MotorwayBlinkingSettings(3,true),1"); out(L, "ExtLightSwitchOnSensitivity", "1,1");
        // ---- driver assistance
        String A = "DSICarDriverAssistance"; out(A, "ACCViewOptions", "ACCViewOptions{timegap drivingProgram setFactoryDefault;configuration=ACCConfiguration{drivingPrograms=ACCAvailableDrivingPrograms{*}}},1"); out(A, "ACCTimeGap", "3,1"); out(A, "ACCDrivingProgram", "2,1");
        out(A, "AWVViewOptions", "AWVViewOptions{system warning distanceWarning setFactoryDefault},1"); out(A, "AWVSystem", "1,1"); out(A, "AWVWarning", "true,1"); out(A, "AWVDistanceWarning", "true,1");
        out(A, "LDWHCAViewOptions", "LDWHCAViewOptions{ldwhcaSystemOnOff ldwhcaSetFactoryDefault},1"); out(A, "LDWHCASystemOnOff", "true,1"); out(A, "MKEViewOptions", "MKEViewOptions{systemOnOff mkeSetFactoryDefault},1"); out(A, "MKESystemOnOff", "true,1");
        // ---- driving profiles: 5 eco, 2 normal, 6 race, 7 individual
        String P = "DSICarDrivingCharacteristics"; out(P, "CharismaViewOptions", "CharismaViewOptions{activeProfile profileAutoNormal profileEfficiency profileRaceSport profileIndividual setFactoryDefault;configuration=CharismaConfiguration{profilesAvailable=CharismaProfiles{*}}},1");
        out(P, "CharismaActiveProfile", i(get("profile")) + ",1"); out(P, "CharismaContent", "2,1");
        // ---- eco: no reasons why the engine did not stop
        out("DSICarEco", "StartStopViewOptions", "StartStopViewOptions{state},1");
    }
    private void trip(String s, String n, double km, double min, double l) {
        out(s, "BC" + n + "AverageConsumption1", "CarBCConsumption(1," + round(l / km * 100, 1) + ",0),1");
        out(s, "BC" + n + "General", "BC" + n + "GeneralData(CarBCDistance(1," + round(km, 1) + ",0),CarBCSpeed(1," + i(km / min * 60) + ",0),CarBCTime(1," + i(min) + ")),1");
    }

    /** The value of an attribute, or null if it is not the car's. */
    String first(String s, int inst, String u) { return on && inst == 0 ? (String) values.get(s + "." + u) : null; }
    /** What the driver set, as the values themselves. */
    Object[] chosen(String s, String u) { synchronized (set) { return (Object[]) set.get(s + "." + u); } }

    /** A switch changed on the unit: the car takes it over and says so. */
    boolean request(Car.Service v, String s, String n, Object[] a) {
        if (!on || !s.startsWith("DSICar") || s.equals("DSICarplay") || s.equals("DSICarlife")) return false;
        if (n.equals("setCharismaActiveProfile")) { act("vehicle", "profile=" + a[0]); return true; }
        if (n.equals("setBCMenueConfig")) { chose(v, s, "updateBCMenue" + (((Integer) a[1]).intValue() + 1) + "Config", new Object[] { a[0], new Integer(1) }); return true; }
        if (n.equals("resetBCMenue")) { synchronized (this) { if (((Integer) a[0]).intValue() == 0) { tripKm = 0.1; tripMin = 0.2; tripL = 0.01; } else { longKm = 0.1; longMin = 0.2; longL = 0.01; } } change(false); return true; }
        if (n.startsWith("requestStartStop") && n.endsWith("List")) return false;
        if (!n.startsWith("set") || a.length == 0) return false;
        Method m = v.told("update" + n.substring(3)); if (m == null) return false;
        Class[] t = m.getParameterTypes(); if (t.length != a.length + 1) return false;
        Object[] o = new Object[t.length]; for (int k = 0; k < a.length; k++) { if (!Car.fits(t[k], a[k])) return false; o[k] = a[k]; } o[a.length] = new Integer(1);
        Car.say("setting " + s + "." + n.substring(3) + Car.args(a)); chose(v, s, m.getName(), o); return true;
    }
    private void chose(Car.Service v, String s, String u, Object[] o) { synchronized (set) { set.put(s + "." + u, o); } v.now(u); }

    // ---- objects with named fields: Name{a b c;x=1;y=Other(2)}; a name alone is an option the car has, or true; * is all of them
    static Object build(Class ifc, Class c, String in) throws Exception {
        Object o = whole(c, 0); Field[] f = c.getDeclaredFields(); List parts = new ArrayList(); int b = 0, deep = 0;
        for (int e = 0; e < in.length(); e++) { char x = in.charAt(e); if (x == '(' || x == '[' || x == '{') deep++; else if (x == ')' || x == ']' || x == '}') deep--; else if (x == ';' && deep == 0) { parts.add(in.substring(b, e)); b = e + 1; } }
        parts.add(in.substring(b));
        for (int k = 0; k < parts.size(); k++) {
            String p = ((String) parts.get(k)).trim(); int e = p.indexOf('='), g = p.indexOf('{'); if (g >= 0 && g < e) e = -1; String[] n = e < 0 ? Car.words(p) : new String[] { p.substring(0, e).trim() };
            for (int q = 0; q < n.length; q++) { boolean hit = false; for (int j = 0; j < f.length; j++) if (!Modifier.isStatic(f[j].getModifiers()) && (n[q].equals("*") || f[j].getName().equalsIgnoreCase(n[q]))) {
                f[j].setAccessible(true); Class t = f[j].getType(); f[j].set(o, e >= 0 ? Car.make(ifc, t, p.substring(e + 1).trim()) : t == Boolean.TYPE ? (Object) Boolean.TRUE : t == Integer.TYPE ? (Object) new Integer(1) : Car.make(ifc, t, "CarViewOption(2,0)")); hit = true; }
                if (!hit && n[q].length() > 0) Car.say("no field " + n[q] + " in " + Car.simple(c.getName())); }
        }
        return o;
    }
    /** An object whose parts are objects too, not null: the HMI looks into them. */
    private static Object whole(Class c, int deep) throws Exception {
        Object o = c.newInstance(); if (deep > 3) return o; Field[] f = c.getDeclaredFields();
        for (int k = 0; k < f.length; k++) if (!Modifier.isStatic(f[k].getModifiers()) && !f[k].getType().isPrimitive()) { f[k].setAccessible(true); if (f[k].get(o) == null) f[k].set(o, f[k].getType().getName().startsWith(Car.PKG) ? whole(f[k].getType(), deep + 1) : Car.deflt(f[k].getType(), null)); }
        return o;
    }
}
