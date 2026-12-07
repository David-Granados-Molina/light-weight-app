import { Routes } from '@angular/router';
import { adminGuard, authGuard, guestGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'inicio' },
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login/login').then((m) => m.Login),
  },
  // Sin guard, y es deliberado: `guestGuard` echaría de aquí a quien tenga la
  // sesión abierta en el mismo móvil donde abre el correo, y `authGuard` a quien
  // no la tenga, que es el caso normal. El permiso es el token del enlace.
  {
    path: 'restablecer',
    loadComponent: () => import('./features/auth/restablecer/restablecer').then((m) => m.Restablecer),
  },
  {
    path: 'inicio',
    canActivate: [authGuard],
    loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
  },
  // "Registrar entreno hoy": elegir rutina o entreno libre, y luego la pantalla
  // guiada. `registrar` se queda para editar un entreno ya guardado, que es
  // otra cosa: allí se corrige una hoja entera, aquí se entrena.
  {
    path: 'entrenar',
    canActivate: [authGuard],
    loadComponent: () => import('./features/entrenar/inicio-entreno').then((m) => m.InicioEntreno),
  },
  {
    path: 'entrenar/sesion',
    canActivate: [authGuard],
    loadComponent: () => import('./features/entrenar/sesion-guiada').then((m) => m.SesionGuiada),
  },
  {
    path: 'registrar',
    canActivate: [authGuard],
    loadComponent: () => import('./features/register/register-workout').then((m) => m.RegisterWorkout),
  },
  {
    path: 'historial',
    canActivate: [authGuard],
    loadComponent: () => import('./features/history/history').then((m) => m.History),
  },
  {
    path: 'galeria',
    canActivate: [authGuard],
    loadComponent: () => import('./features/gallery/exercise-gallery').then((m) => m.ExerciseGallery),
  },
  {
    path: 'progreso',
    canActivate: [authGuard],
    loadComponent: () => import('./features/progress/progress').then((m) => m.Progress),
  },
  {
    path: 'perfil',
    canActivate: [authGuard],
    loadComponent: () => import('./features/profile/profile').then((m) => m.Profile),
  },
  // La dieta es de quien está dentro; hoy solo el admin llega hasta aquí, porque
  // el botón vive en su perfil, pero la API es por usuario y no hace falta tocar
  // nada aquí el día que se abra al resto.
  {
    path: 'dieta',
    canActivate: [authGuard],
    loadComponent: () => import('./features/diet/diet').then((m) => m.DietScreen),
  },
  {
    path: 'calendario',
    canActivate: [authGuard],
    loadComponent: () => import('./features/calendar/calendar').then((m) => m.Calendar),
  },
  {
    path: 'rutinas',
    canActivate: [authGuard],
    loadComponent: () => import('./features/routines/routines-list').then((m) => m.RoutinesList),
  },
  {
    path: 'rutinas/nueva',
    canActivate: [authGuard],
    loadComponent: () => import('./features/routines/routine-form').then((m) => m.RoutineForm),
  },
  {
    path: 'rutinas/:id',
    canActivate: [authGuard],
    loadComponent: () => import('./features/routines/routine-form').then((m) => m.RoutineForm),
  },
  {
    path: 'amigos',
    canActivate: [adminGuard],
    loadComponent: () => import('./features/friends/friends-list').then((m) => m.FriendsList),
  },
  {
    path: 'amigos/:userId/historial',
    canActivate: [adminGuard],
    loadComponent: () => import('./features/history/history').then((m) => m.History),
  },
  {
    path: 'amigos/:userId/progreso',
    canActivate: [adminGuard],
    loadComponent: () => import('./features/progress/progress').then((m) => m.Progress),
  },
  {
    path: 'amigos/:userId/rutinas',
    canActivate: [adminGuard],
    loadComponent: () => import('./features/friends/friend-routines').then((m) => m.FriendRoutines),
  },
  // El admin monta y edita rutinas ajenas con el mismo formulario que las suyas;
  // el `userId` de la ruta es lo único que las distingue.
  {
    path: 'amigos/:userId/rutinas/nueva',
    canActivate: [adminGuard],
    loadComponent: () => import('./features/routines/routine-form').then((m) => m.RoutineForm),
  },
  {
    path: 'amigos/:userId/rutinas/:id',
    canActivate: [adminGuard],
    loadComponent: () => import('./features/routines/routine-form').then((m) => m.RoutineForm),
  },
  { path: '**', redirectTo: 'inicio' },
];
