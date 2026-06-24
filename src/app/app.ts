import { Component, OnInit, ChangeDetectorRef, HostListener, ViewChild, ElementRef } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { TicketService } from './services-ticket/ticket-service';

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

  chatTicket: any = null;
  chatMessages: any[] = [];
  chatMessageText: string = '';
  chatCargando: boolean = false;
  chatSubiendoImagen: boolean = false;
  @ViewChild('chatMessagesContainer') chatMessagesContainer!: ElementRef;
  @ViewChild('chatImageInput') chatImageInput!: ElementRef;

  constructor(
    private cdr: ChangeDetectorRef,
    private router: Router,
    private service: TicketService,
    private sanitizer: DomSanitizer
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

  // === USER MANAGEMENT (admin) ===
  cargarUsuarios(): void {
    if (!this.token) return;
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
    this.cdr.detectChanges();
    this.cargarMensajes(ticket.id);
  }

  cerrarChat(): void {
    this.chatTicket = null;
    this.chatMessages = [];
    this.chatMessageText = '';
    this.chatCargando = false;
    this.cdr.detectChanges();
  }

  cargarMensajes(ticketId: number): void {
    if (!this.token) {
      this.chatCargando = false;
      this.cdr.detectChanges();
      return;
    }
    this.service.getTicketMessages(ticketId, this.token).subscribe({
      next: (data: any) => {
        this.chatMessages = Array.isArray(data) ? data : (data?.messages || []);
        this.chatCargando = false;
        this.cdr.detectChanges();
        setTimeout(() => this.scrollChatAlFinal(), 100);
      },
      error: () => {
        this.chatCargando = false;
        this.cdr.detectChanges();
      }
    });
  }

  enviarMensaje(): void {
    const texto = this.chatMessageText?.trim();
    if (!texto || !this.chatTicket) {
      this.chatCargando = false;
      return;
    }
    this.chatCargando = true;
    this.service.sendTicketMessage(this.chatTicket.id, texto, this.token).subscribe({
      next: (res: any) => {
        if (res?.estado !== false) {
          this.chatMessageText = '';
          this.cargarMensajes(this.chatTicket.id);
        } else {
          this.mostrarNotificacion('danger', res.mensaje || 'Error al enviar el mensaje.');
          this.chatCargando = false;
        }
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        const msg = err.error?.mensaje || err.error?.title || 'Error al enviar el mensaje.';
        this.mostrarNotificacion('danger', msg);
        this.chatCargando = false;
        this.cdr.detectChanges();
      }
    });
  }

  esMensajePropio(msg: any): boolean {
    return msg.userId === this.userData?.userId;
  }

  // === IMAGEN EN CHAT ===
  onImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files?.length) return;
    const file = input.files[0];
    if (!file.type.startsWith('image/')) {
      this.mostrarNotificacion('danger', 'Solo se permiten imágenes.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      this.mostrarNotificacion('danger', 'La imagen no puede superar los 10 MB.');
      return;
    }
    this.chatSubiendoImagen = true;
    this.service.uploadTicketImage(this.chatTicket.id, file, this.token).subscribe({
      next: (res: any) => {
        const imageUrl = typeof res === 'string' ? res : (res?.imageUrl || res?.url || res?.data || '');
        if (!imageUrl) {
          this.mostrarNotificacion('danger', 'Error al obtener la URL de la imagen.');
          this.chatSubiendoImagen = false;
          return;
        }
        this.service.sendTicketMessage(this.chatTicket.id, imageUrl, this.token).subscribe({
          next: () => {
            this.chatSubiendoImagen = false;
            this.cargarMensajes(this.chatTicket.id);
          },
          error: () => {
            this.chatSubiendoImagen = false;
            this.mostrarNotificacion('danger', 'Error al enviar la imagen.');
          }
        });
      },
      error: (err: any) => {
        this.chatSubiendoImagen = false;
        const msg = err.error?.mensaje || err.error?.title || 'Error al subir la imagen.';
        this.mostrarNotificacion('danger', msg);
      }
    });
    input.value = '';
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
      const el = this.chatMessagesContainer?.nativeElement;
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
  estadoLabel(status: string): string {
    const map: any = { open: 'Pendiente', closed: 'Realizado', rejected: 'Rechazado' };
    return map[status] || status;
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
