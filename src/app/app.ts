import { Component, OnInit, ChangeDetectorRef, HostListener, NgZone } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { of } from 'rxjs';
import { environment } from '../environments/environment';
import { DomSanitizer, SafeHtml, SafeUrl } from '@angular/platform-browser';
import { TicketService } from './services-ticket/ticket-service';
import * as signalR from '@microsoft/signalr';

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  standalone: false,
  styleUrl: './app.css'
})
export class App implements OnInit {
  estaLogueado: boolean = false;
  sidebarActiva: string = 'tus-tickets';
  usuario: string = '';
  mostrarDrawer: boolean = false;
  userData: any = null;
  rolUsuario: string = 'viewer';

  tickets: any[] = [];
  usuarios: any[] = [];
  notificacion: { tipo: string; mensaje: string } | null = null;
  private timeoutId: any = null;

  createForm: any = { title: '', description: '', priority: 'medium' };
  editMode: boolean = false;
  editTicketId: number | null = null;
  tabTickets: string = 'enviados';

  ticketSeleccionado: any = null;
  ticketDetalle: any = null;
  agentes: any[] = [];
  areas: any[] = [];
  detalleForm: any = { title: '', assignedToId: null, area: null };

  get agentesFiltrados(): any[] {
    const areaSel = this.detalleForm?.area;
    return this.agentes.filter(u => {
      const role = (u.role || u.Role || '').toLowerCase();
      if (role === 'viewer') return false;
      if (role === 'admin') return true;
      if (!areaSel) return true;
      const userArea = u.area ?? u.Area ?? u.areaId ?? u.AreaId ?? u.teamId ?? u.TeamId;
      return userArea != null && userArea == areaSel;
    });
  }

  chatTicket: any = null;
  chatMessages: any[] = [];
  chatMessageText: string = '';
  chatCargando: boolean = false;
  chatSubiendoImagen: boolean = false;
  chatSelectedImage: File | null = null;
  chatImagePreviewUrl: any = null;
  private hubConnection: signalR.HubConnection | null = null;
  chatTypingUser: string | null = null;
  private typingTimeout: any = null;
  private typingSendTimer: any = null;
  private lastTypingSent: number = 0;
  private chatPollingTimer: any = null;
  // chatMessagesContainer removed (use querySelector)
  // fileInput replaced with getElementById

  constructor(
    private cdr: ChangeDetectorRef,
    private router: Router,
    private service: TicketService,
    private sanitizer: DomSanitizer,
    private ngZone: NgZone
  ) {}

  get esLanding(): boolean {
    return this.router.url === '/';
  }

  get esAdmin(): boolean {
    return this.rolUsuario === 'admin';
  }

  get esAgent(): boolean {
    return this.rolUsuario === 'agent';
  }

  get esViewer(): boolean {
    return this.rolUsuario === 'viewer';
  }

  get puedeEditarBorrar(): boolean {
    return this.esAdmin || this.esAgent;
  }

  get inicialUsuario(): string {
    return this.usuario ? this.usuario.charAt(0).toUpperCase() : '?';
  }

  get token(): string {
    return sessionStorage.getItem('token') || '';
  }

  get ticketsVisibles(): any[] {
    return this.tickets.filter(t => !t.isDeleted).map(t => ({ ...t, progress: t.progress ?? 0 }));
  }

  get ticketsEnviados(): any[] {
    if (!this.userData) return [];
    return this.ticketsVisibles.filter(t => t.createdById === this.userData.userId);
  }

  get totalEnviados(): number {
    return this.ticketsEnviados.length;
  }

  get completados(): number {
    return this.ticketsEnviados.filter(t => t.status === 'closed').length;
  }

  get progreso(): number {
    if (this.totalEnviados === 0) return 0;
    return Math.round((this.completados / this.totalEnviados) * 100);
  }

  ngOnInit(): void {
    this.verificarSesion();
    this.router.events
      .pipe(filter(event => event instanceof NavigationEnd))
      .subscribe(() => this.verificarSesion());
  }

  private mapearRol(role: any): string {
    console.log('[mapearRol app.ts] input RAW:', role, 'type:', typeof role);
    if (role === 'user') return 'viewer';
    const map: Record<string, string> = { '1': 'admin', '2': 'viewer', '3': 'agent' };
    const mapped = map[String(role)];
    if (mapped) { console.log('[mapearRol app.ts] mapped to:', mapped); return mapped; }
    const fallback = (role || 'viewer').toString().toLowerCase();
    console.log('[mapearRol app.ts] fallback to:', fallback);
    return fallback;
  }

  private verificarSesion(): void {
    this.estaLogueado = sessionStorage.getItem('logueado') === 'true';
    if (this.estaLogueado) {
      this.usuario = sessionStorage.getItem('usuario') || '';
      const raw = sessionStorage.getItem('userData');
      this.userData = raw ? JSON.parse(raw) : null;
      console.log('[verificarSesion] userData.role from storage:', this.userData?.role);
      this.rolUsuario = this.mapearRol(this.userData?.role);
      console.log('[verificarSesion] rolUsuario final:', this.rolUsuario);
      this.cargarTickets();
    }
    this.cdr.detectChanges();
  }

  // === SIDE DRAWER ===
  toggleDrawer(event: Event): void {
    event.stopPropagation();
    this.mostrarDrawer = !this.mostrarDrawer;
    this.cdr.detectChanges();
  }

  cerrarDrawer(): void {
    this.mostrarDrawer = false;
    this.cdr.detectChanges();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.cerrarDrawer();
  }

  // === TICKETS ===
  cargarTickets(): void {
    if (!this.token) return;
    this.service.getTicketInbox(this.token).subscribe({
      next: (data: any) => {
        this.tickets = data || [];
        this.cdr.detectChanges();
      },
      error: () => this.cdr.detectChanges()
    });
  }

  // === NOTIFICACIONES ===
  private mostrarNotificacion(tipo: string, mensaje: string): void {
    this.notificacion = { tipo, mensaje };
    if (this.timeoutId) clearTimeout(this.timeoutId);
    this.timeoutId = setTimeout(() => {
      this.notificacion = null;
      this.cdr.detectChanges();
    }, 5000);
    this.cdr.detectChanges();
  }

  // === TICKET FORM ===
  resetForm(): void {
    this.createForm = { title: '', description: '', priority: 'medium' };
    this.editMode = false;
    this.editTicketId = null;
    this.ticketSeleccionado = null;
  }

  crearTicket(): void {
    if (!this.createForm.title || !this.createForm.description) {
      this.mostrarNotificacion('danger', 'Completá todos los campos obligatorios.');
      return;
    }
    const dto: any = {
      title: this.createForm.title.trim(),
      description: this.createForm.description.trim(),
      priority: this.createForm.priority
    };

    this.service.createTicket(dto, this.token).subscribe({
      next: (res: any) => {
        if (res.estado) {
          this.mostrarNotificacion('success', res.mensaje || 'Ticket creado correctamente.');
          this.resetForm();
          this.cargarTickets();
        } else {
          this.mostrarNotificacion('danger', res.mensaje || 'Error al crear el ticket.');
        }
      },
      error: (err: any) => {
        const msg = err.error?.mensaje || err.error?.title || 'Error al conectar con el servidor.';
        this.mostrarNotificacion('danger', msg);
      }
    });
  }

  iniciarEdicion(ticket: any): void {
    this.createForm = {
      title: ticket.title,
      description: ticket.description,
      priority: ticket.priority
    };
    this.editMode = true;
    this.editTicketId = ticket.id;
    this.ticketSeleccionado = ticket;
    this.sidebarActiva = 'crear-ticket';
    this.cdr.detectChanges();
  }

  guardarEdicion(): void {
    if (!this.editTicketId) return;
    const dto = {
      title: this.createForm.title.trim(),
      description: this.createForm.description.trim(),
      priority: this.createForm.priority
    };
    this.service.updateTicket(this.editTicketId, dto, this.token).subscribe({
      next: (res: any) => {
        if (res.estado) {
          this.mostrarNotificacion('success', res.mensaje || 'Ticket actualizado correctamente.');
          this.resetForm();
          this.cargarTickets();
        } else {
          this.mostrarNotificacion('danger', res.mensaje || 'Error al actualizar el ticket.');
        }
      },
      error: (err: any) => {
        const msg = err.error?.mensaje || err.error?.title || 'Error al conectar con el servidor.';
        this.mostrarNotificacion('danger', msg);
      }
    });
  }

  eliminarTicket(id: number): void {
    if (!confirm('¿Estás seguro de eliminar este ticket?')) return;
    this.service.deleteTicket(id, this.token).subscribe({
      next: (res: any) => {
        if (res.estado) {
          this.tickets = this.tickets.filter(t => t.id !== id);
          this.mostrarNotificacion('success', res.mensaje || 'Ticket eliminado correctamente.');
          this.cdr.detectChanges();
        } else {
          this.mostrarNotificacion('danger', res.mensaje || 'Error al eliminar el ticket.');
        }
      },
      error: (err: any) => {
        const msg = err.error?.mensaje || err.error?.title || 'Error al conectar con el servidor.';
        this.mostrarNotificacion('danger', msg);
      }
    });
  }

  toggleEstado(ticket: any): void {
    const nuevoStatus = ticket.status === 'closed' ? 'open' : 'closed';
    const dto = {
      title: ticket.title,
      description: ticket.description,
      priority: ticket.priority,
      status: nuevoStatus
    };
    this.service.updateTicket(ticket.id, dto, this.token).subscribe({
      next: (res: any) => {
        if (res.estado) {
          ticket.status = nuevoStatus;
          this.mostrarNotificacion('success', nuevoStatus === 'closed' ? 'Ticket completado.' : 'Ticket reabierto.');
          this.cdr.detectChanges();
        } else {
          this.mostrarNotificacion('danger', res.mensaje || 'Error al actualizar el estado.');
        }
      },
      error: (err: any) => {
        const msg = err.error?.mensaje || err.error?.title || 'Error al conectar con el servidor.';
        this.mostrarNotificacion('danger', msg);
      }
    });
  }

  // === TICKET DETAIL ===
  verDetalleTicket(ticket: any): void {
    this.sidebarActiva = 'detalle-ticket';
    this.ticketDetalle = null;
    this.detalleForm = { title: '', assignedToId: null, area: null };
    this.service.getTicketDetail(ticket.id || ticket.Id, this.token).subscribe({
      next: (data: any) => {
        this.ticketDetalle = data;
        this.detalleForm.title = data.title || data.Title || '';
        this.detalleForm.assignedToId = data.assignedToId ?? data.AssignedToId ?? null;
        this.detalleForm.area = data.area ?? data.Area ?? null;
        this.cdr.detectChanges();
      },
      error: () => {
        this.mostrarNotificacion('danger', 'Error al cargar el detalle del ticket.');
        this.sidebarActiva = 'tus-tickets';
        this.cdr.detectChanges();
      }
    });
    this.cargarAreas();
    this.cargarAgentes();
    this.cerrarDrawer();
    this.cdr.detectChanges();
  }

  onAreaChange(): void {
    const areaSel = this.detalleForm?.area;
    if (areaSel && this.detalleForm?.assignedToId) {
      const asignadoValido = this.agentesFiltrados.some(a => {
        const id = a.userId || a.UserId || a.id || a.Id;
        return id == this.detalleForm.assignedToId;
      });
      if (!asignadoValido) {
        this.detalleForm.assignedToId = null;
      }
    }
  }

  guardarDetalleTicket(): void {
    if (!this.ticketDetalle) return;
    const id = this.ticketDetalle.id || this.ticketDetalle.Id;
    const dto: any = {};
    if (this.detalleForm.title?.trim()) dto.title = this.detalleForm.title.trim();
    if (this.detalleForm.assignedToId !== null && this.detalleForm.assignedToId !== undefined) dto.assignedToId = this.detalleForm.assignedToId;
    else dto.assignedToId = null;
    if (this.detalleForm.area !== null && this.detalleForm.area !== undefined) dto.area = this.detalleForm.area;
    else dto.area = null;
    if (!dto.title) {
      this.mostrarNotificacion('danger', 'El título no puede estar vacío.');
      return;
    }
    this.service.updateTicket(id, dto, this.token).subscribe({
      next: (res: any) => {
        if (res.estado !== false) {
          this.mostrarNotificacion('success', 'Ticket actualizado correctamente.');
          this.cerrarDetalleTicket();
          this.cargarTickets();
        } else {
          this.mostrarNotificacion('danger', res.mensaje || 'Error al actualizar el ticket.');
        }
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        const msg = err.error?.mensaje || err.error?.title || 'Error al actualizar el ticket.';
        this.mostrarNotificacion('danger', msg);
        this.cdr.detectChanges();
      }
    });
  }

  cerrarDetalleTicket(): void {
    this.ticketDetalle = null;
    this.detalleForm = { title: '', assignedToId: null, area: null };
    this.sidebarActiva = 'tus-tickets';
    this.cdr.detectChanges();
  }

  private cargarAreas(): void {
    if (!this.token) return;
    this.service.getAreas(this.token).subscribe({
      next: (data: any) => {
        this.areas = Array.isArray(data) ? data : [];
        this.cdr.detectChanges();
      },
      error: () => this.cdr.detectChanges()
    });
  }

  private cargarAgentes(): void {
    if (!this.token) return;
    this.service.getUsers(this.token).subscribe({
      next: (data: any) => {
        const users = Array.isArray(data) ? data : [];
        this.agentes = users;
        this.cdr.detectChanges();
      },
      error: () => this.cdr.detectChanges()
    });
  }

  // === USER MANAGEMENT (admin) ===
  cargarUsuarios(): void {
    if (!this.token) return;
    this.cargarAreas();
    this.service.getUsers(this.token).subscribe({
      next: (data: any) => {
        this.usuarios = Array.isArray(data) ? data : [];
        this.cdr.detectChanges();
      },
      error: () => this.cdr.detectChanges()
    });
  }

  cambiarRolUsuario(user: any, event: Event): void {
    const select = event.target as HTMLSelectElement;
    const nuevoRol = select.value;
    const anterior = user.Role;
    if (!confirm(`¿Cambiar el rol de ${user.Username} a "${nuevoRol}"?`)) {
      select.value = anterior;
      return;
    }
    console.log('[cambiarRolUsuario] sending:', { userId: user.UserId || user.userId, nuevoRol, token: this.token?.slice(0, 20) + '...' });
    this.service.updateUserRole(user.UserId || user.userId, nuevoRol, this.token).subscribe({
      next: (res: any) => {
        if (res.estado !== false) {
          user.Role = nuevoRol;
          this.mostrarNotificacion('success', `Rol de ${user.Username} actualizado a "${nuevoRol}"`);
        } else {
          select.value = anterior;
          this.mostrarNotificacion('danger', res.mensaje || 'Error al actualizar el rol.');
        }
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        select.value = anterior;
        console.error('[cambiarRolUsuario] error:', err);
        console.error('[cambiarRolUsuario] error.error:', err.error);
        const msg = err.error?.mensaje || err.error?.title || 'Error al actualizar el rol.';
        this.mostrarNotificacion('danger', msg);
        this.cdr.detectChanges();
      }
    });
  }

  cambiarAreaUsuario(user: any, event: Event): void {
    const select = event.target as HTMLSelectElement;
    const nuevoAreaId = select.value === '' ? null : Number(select.value);
    const userId = user.UserId || user.userId;
    const areaAnterior = user.area ?? user.Area ?? user.areaId ?? user.AreaId ?? null;
    this.service.updateUserArea(userId, nuevoAreaId, this.token).subscribe({
      next: (res: any) => {
        if (res.estado !== false) {
          user.area = nuevoAreaId;
          user.Area = nuevoAreaId;
          user.areaId = nuevoAreaId;
          user.AreaId = nuevoAreaId;
          this.mostrarNotificacion('success', `Área de ${user.Username || user.username} actualizada.`);
        } else {
          select.value = areaAnterior == null ? '' : String(areaAnterior);
          this.mostrarNotificacion('danger', res.mensaje || 'Error al actualizar el área.');
        }
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        select.value = areaAnterior == null ? '' : String(areaAnterior);
        console.error('[cambiarAreaUsuario] error:', err);
        console.error('[cambiarAreaUsuario] error.error:', err.error);
        const msg = err.error?.mensaje || err.error?.title || 'Error al actualizar el área.';
        this.mostrarNotificacion('danger', msg);
        this.cdr.detectChanges();
      }
    });
  }

  // === PROGRESO ===
  esCoordinador(ticket: any): boolean {
    return this.esAdmin || (ticket.assignedToUsername === this.usuario);
  }

  onProgresoChange(ticket: any, event: Event): void {
    const input = event.target as HTMLInputElement;
    const nuevoProgreso = parseInt(input.value, 10);
    if (nuevoProgreso === 100 && ticket.status !== 'closed') {
      const prev = ticket.progress || 0;
      if (confirm('¿Quieres dar por finalizado el ticket?')) {
        this.actualizarProgreso(ticket, 100, true);
      } else {
        input.value = prev.toString();
      }
    } else {
      this.actualizarProgreso(ticket, nuevoProgreso, false);
    }
  }

  private actualizarProgreso(ticket: any, progreso: number, cerrar: boolean): void {
    const dto: any = {
      title: ticket.title,
      description: ticket.description,
      priority: ticket.priority,
      progress: progreso
    };
    if (cerrar) dto.status = 'closed';

    this.service.updateTicket(ticket.id, dto, this.token).subscribe({
      next: (res: any) => {
        if (res.estado !== false) {
          ticket.progress = progreso;
          if (cerrar) {
            ticket.status = 'closed';
            this.mostrarNotificacion('success', 'Ticket finalizado correctamente.');
          }
          this.cdr.detectChanges();
        } else {
          this.mostrarNotificacion('danger', res.mensaje || 'Error al actualizar el progreso.');
        }
      },
      error: (err: any) => {
        const msg = err.error?.mensaje || err.error?.title || 'Error al actualizar el progreso.';
        this.mostrarNotificacion('danger', msg);
      }
    });
  }

  actualizarProgresoPreview(ticket: any, event: Event): void {
    const input = event.target as HTMLInputElement;
    ticket.progress = parseInt(input.value, 10);
  }

  // === CHAT ===
  abrirChat(ticket: any, event?: Event): void {
    if (event) event.stopPropagation();
    this.chatTicket = ticket;
    this.chatMessages = [];
    this.chatMessageText = '';
    this.chatCargando = true;
    this.chatSubiendoImagen = false;
    this.chatSelectedImage = null;
    this.chatImagePreviewUrl = null;
    this.chatTypingUser = null;
    this.cdr.detectChanges();
    console.log('[chat] abrirChat ticketId:', ticket.id || ticket.Id);
    const ticketId = ticket.id || ticket.Id;
    this.conectarHub(ticketId);
    this.cargarMensajes(ticketId);
    setTimeout(() => {
      if (this.chatCargando) {
        console.warn('[chat] timeout: forzando chatCargando = false');
        this.chatCargando = false;
        this.cdr.detectChanges();
      }
    }, 10000);
    this.iniciarPollingChat(ticketId);
  }

  cerrarChat(): void {
    this.detenerPollingChat();
    this.desconectarHub();
    this.chatTicket = null;
    this.chatMessages = [];
    this.chatMessageText = '';
    this.chatCargando = false;
    this.chatTypingUser = null;
    this.removerImagenSeleccionada();
    this.cdr.detectChanges();
  }

  private conectarHub(ticketId: number): void {
    this.desconectarHub();
    const apiBase = environment.apiUrl.replace('/api/v1', '');
    this.hubConnection = new signalR.HubConnectionBuilder()
      .withUrl(`${apiBase}/hubs/chat?access_token=${this.token}`)
      .withAutomaticReconnect()
      .build();

    this.hubConnection.on('ReceiveMessage', (msg: any) => {
      this.ngZone.run(() => {
        if (!this.chatMessages.find(m => m.id === msg.id)) {
          this.chatMessages = [...this.chatMessages, msg];
          this.cdr.detectChanges();
          setTimeout(() => this.scrollChatAlFinal(), 100);
        }
      });
    });

    this.hubConnection.on('UserTyping', (data: any) => {
      this.ngZone.run(() => {
        if (data.userId !== this.userData?.userId) {
          this.chatTypingUser = data.username;
          this.cdr.detectChanges();
          if (this.typingTimeout) clearTimeout(this.typingTimeout);
          this.typingTimeout = setTimeout(() => {
            this.chatTypingUser = null;
            this.cdr.detectChanges();
          }, 3000);
        }
      });
    });

    this.hubConnection.onreconnected(() => {
      console.log('[chat] SignalR reconectado, recargando mensajes...');
      if (this.chatTicket) {
        this.cargarMensajes(this.chatTicket.id || this.chatTicket.Id);
      }
    });

    this.hubConnection.start().catch(err => console.error('[chat] Error conectando SignalR:', err));
  }

  private desconectarHub(): void {
    if (this.hubConnection) {
      this.hubConnection.stop().catch(() => {});
      this.hubConnection = null;
    }
    if (this.typingTimeout) {
      clearTimeout(this.typingTimeout);
      this.typingTimeout = null;
    }
    if (this.typingSendTimer) {
      clearTimeout(this.typingSendTimer);
      this.typingSendTimer = null;
    }
    this.lastTypingSent = 0;
    this.chatTypingUser = null;
  }

  cargarMensajes(ticketId: number): void {
    if (!this.token) {
      this.chatCargando = false;
      this.cdr.detectChanges();
      return;
    }
    console.log('[chat] cargarMensajes ticketId:', ticketId);
    this.service.getTicketMessages(ticketId, this.token).subscribe({
      next: (data: any) => {
        console.log('[chat] mensajes recibidos:', Array.isArray(data) ? data.length : 'otro', data);
        const nuevos = Array.isArray(data) ? data : (data?.messages || []);
        for (const msg of nuevos) {
          if (!this.chatMessages.find(m => m.id === msg.id)) {
            this.chatMessages = [...this.chatMessages, msg];
          }
        }
        this.chatCargando = false;
        this.cdr.detectChanges();
        setTimeout(() => this.scrollChatAlFinal(), 100);
      },
      error: (err: any) => {
        console.error('[chat] error cargarMensajes:', err);
        this.chatCargando = false;
        this.cdr.detectChanges();
      }
    });
  }

  private iniciarPollingChat(ticketId: number): void {
    this.detenerPollingChat();
    this.chatPollingTimer = setInterval(() => {
      this.cargarMensajes(ticketId);
    }, 5000);
  }

  private detenerPollingChat(): void {
    if (this.chatPollingTimer) {
      clearInterval(this.chatPollingTimer);
      this.chatPollingTimer = null;
    }
  }

  enviarMensaje(): void {
    console.log('[chat] enviarMensaje llamado');
    const texto = this.chatMessageText?.trim();
    if ((!texto && !this.chatSelectedImage) || !this.chatTicket) {
      console.log('[chat] enviarMensaje: sin contenido ni imagen');
      return;
    }
    this.chatSubiendoImagen = !!this.chatSelectedImage;
    this.cdr.detectChanges();

    const done = () => {
      this.chatMessageText = '';
      this.removerImagenSeleccionada();
      this.chatSubiendoImagen = false;
      this.cdr.detectChanges();
      setTimeout(() => this.scrollChatAlFinal(), 200);
    };
    const fail = (msg: string) => {
      this.mostrarNotificacion('danger', msg);
      this.chatSubiendoImagen = false;
      this.cdr.detectChanges();
    };

    if (!this.chatSelectedImage) {
      console.log('[chat] enviando solo texto');
      this.service.sendTicketMessage(this.chatTicket.id, texto!, this.token).subscribe({
        next: () => { console.log('[chat] texto enviado ok'); done(); },
        error: (err: any) => { console.error('[chat] error al enviar texto:', err); fail('Error al enviar.'); }
      });
      return;
    }

    console.log('[chat] enviando imagen...');
    this.service.uploadTicketImage(this.chatTicket.id, this.chatSelectedImage, this.token).subscribe({
      next: (res: any) => {
        const imageUrl = res ? (typeof res === 'string' ? res : res?.imageUrl || '') : null;
        const apiBase = environment.apiUrl.replace('/api/v1', '');
        const fullImageUrl = imageUrl ? apiBase + imageUrl : null;
        if (!fullImageUrl) { fail('Error al obtener la URL.'); return; }

        console.log('[chat] imagen subida, url:', fullImageUrl);
        this.service.sendTicketMessage(this.chatTicket.id, fullImageUrl, this.token).subscribe({
          next: () => {
            if (texto) {
              console.log('[chat] enviando texto despues de imagen');
              this.service.sendTicketMessage(this.chatTicket.id, texto, this.token).subscribe({
                next: () => { console.log('[chat] todo enviado ok'); done(); },
                error: (err: any) => { console.error('[chat] error al enviar texto:', err); fail('Error al enviar.'); }
              });
            } else {
              console.log('[chat] imagen enviada, sin texto');
              done();
            }
          },
          error: (err: any) => { console.error('[chat] error al enviar imagen-msg:', err); fail('Error al enviar.'); }
        });
      },
      error: (err: any) => { console.error('[chat] error al subir imagen:', err); fail('Error al subir la imagen.'); }
    });
  }

  esMensajePropio(msg: any): boolean {
    return msg.userId === this.userData?.userId;
  }

  triggerImageSelect(): void {}

  // === IMAGEN EN CHAT ===
  onImageSelected(e: Event): void {
    if (!(e.target as any)?.files?.length) { return; }
    const fl = (e.target as any).files[0];
    if (!fl.type.startsWith('image/') || fl.size > 10485760) {
      this.mostrarNotificacion('danger', fl.type.startsWith('image/') ? 'La imagen no puede superar los 10 MB.' : 'Solo se permiten imágenes.');
      return;
    }
    this.chatSelectedImage = fl;
    this.chatImagePreviewUrl = this.sanitizer.bypassSecurityTrustUrl(URL.createObjectURL(fl));
    try { (document.getElementById('chatFileInput') as any).value = ''; } catch(_e) {}
  }

  removerImagenSeleccionada(): void {
    try { URL.revokeObjectURL(this.chatImagePreviewUrl as any); } catch(_e) {}
    this.chatSelectedImage = null;
    this.chatImagePreviewUrl = null;
  }

  onChatInput(): void {
    this.cdr.detectChanges();
    if (!this.hubConnection || !this.chatTicket) return;
    const now = Date.now();
    if (this.chatMessageText.trim()) {
      if (now - this.lastTypingSent > 2000) {
        this.lastTypingSent = now;
        this.hubConnection.invoke('NotifyTyping', this.chatTicket.id || this.chatTicket.Id).catch(() => {});
      }
      if (this.typingSendTimer) clearTimeout(this.typingSendTimer);
      this.typingSendTimer = setTimeout(() => {
        this.lastTypingSent = 0;
      }, 3000);
    }
  }

  // === LINKS E IMAGENES EN MENSAJES ===
  formatearMensaje(content: string): SafeHtml {
    if (!content) return '';
    let html = content
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
    const urlPattern = /(https?:\/\/[^\s<]+)/gi;
    html = html.replace(urlPattern, (url) => {
      if (/\.(jpg|jpeg|png|gif|webp|svg|bmp)(\?.*)?$/i.test(url)) {
        return `<img src="${url}" class="chat-img" alt="Imagen" />`;
      }
      return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="chat-link">${url}</a>`;
    });
    return this.sanitizer.bypassSecurityTrustHtml(html.replace(/\n/g, '<br>'));
  }

  private scrollChatAlFinal(): void {
    try {
      const el = document.querySelector('.chat-messages');
      if (el) el.scrollTop = el.scrollHeight;
    } catch {}
  }

  // === REFRESCO REACTIVO ===
  cambiarTabTickets(tab: string): void {
    this.tabTickets = tab;
    this.cargarTickets();
    this.cdr.detectChanges();
  }

  // === LABELS ===
  estadoLabel(ticket: any): string {
    const status = (ticket.status || ticket.Status || '').toLowerCase();
    if (status === 'closed') return 'Finalizado';
    const assigned = ticket.assignedToId ?? ticket.AssignedToId;
    if (assigned != null) return 'En proceso';
    return 'Pendiente';
  }

  claseEstado(ticket: any): string {
    const status = (ticket.status || ticket.Status || '').toLowerCase();
    if (status === 'closed') return 'badge-finalizado';
    const assigned = ticket.assignedToId ?? ticket.AssignedToId;
    if (assigned != null) return 'badge-enproceso';
    return 'badge-pendiente';
  }

  prioridadLabel(p: string): string {
    const map: any = { low: 'Baja', medium: 'Media', high: 'Alta' };
    return map[p] || p;
  }

  fechaLabel(f: string): string {
    if (!f) return '—';
    const d = new Date(f);
    return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  // === AVATAR COLOR ===
  avatarColor(nombre: string): string {
    const colors = ['#d946ef', '#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6'];
    let hash = 0;
    for (let i = 0; i < (nombre || '').length; i++) {
      hash = nombre.charCodeAt(i) + ((hash << 5) - hash);
    }
    return colors[Math.abs(hash) % colors.length];
  }

  inicialDe(nombre: string): string {
    return (nombre || '?').charAt(0).toUpperCase();
  }

  // === SESION ===
  cerrarSesion(): void {
    this.estaLogueado = false;
    this.sidebarActiva = 'tus-tickets';
    this.mostrarDrawer = false;
    this.tickets = [];
    this.ticketSeleccionado = null;
    sessionStorage.removeItem('logueado');
    sessionStorage.removeItem('usuario');
    sessionStorage.removeItem('userData');
    sessionStorage.removeItem('token');
    this.router.navigate(['/login']);
    this.cdr.detectChanges();
  }

  scrollA(id: string): void {
    if (!this.esLanding) {
      this.router.navigate(['/']);
      return;
    }
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  irALogin(): void {
    this.router.navigate(['/login']);
  }

  irARegistro(): void {
    this.router.navigate(['/registro']);
  }

  seleccionarOpcion(opcion: string): void {
    this.sidebarActiva = opcion;
    if (opcion === 'tus-tickets') {
      this.tabTickets = 'enviados';
      this.cargarTickets();
    } else if (opcion === 'crear-ticket') {
      this.resetForm();
    } else if (opcion === 'historial-ticket') {
        // keep current ticketSeleccionado
    } else if (opcion === 'usuarios') {
      this.cargarUsuarios();
    }
    this.cerrarDrawer();
    this.cdr.detectChanges();
  }
}
