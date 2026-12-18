package pl.cityhunt;

/** Small, testable policy shared by transport and activity recovery. */
final class RecoveryPolicy {
 static boolean usableSession(String token,String code){return token!=null&&!token.isEmpty()&&code!=null&&code.matches("[A-F0-9]{8}");}
 static boolean canAct(long age,boolean invalid,boolean offline,String connectionError){
  return !invalid&&!offline&&age>=0&&age<=20000&&connectionError.isEmpty();
 }
 static boolean restoreGps(String token,String wanted,long age,boolean invalid,boolean offline,String error,String phase,boolean tracking){
  return !tracking&&!token.isEmpty()&&token.equals(wanted)&&canAct(age,invalid,offline,error)&&
   ("lobby".equals(phase)||"between".equals(phase)||GpsPolicy.inRound(phase));
 }
 static boolean invalid(int status,String code,String message){
  return "ROOM_GONE".equals(code)||"SESSION_INVALID".equals(code)||
   (status==404&&"Pokój nie istnieje".equals(message))||
   ((status==400||status==401)&&"Nieprawidłowa sesja.".equals(message));
 }
}
