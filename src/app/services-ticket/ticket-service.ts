import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root',
})
export class TicketService {

  constructor(private http: HttpClient) { }

  private urlAuth = environment.apiUrl + '/Auth/'
  private urlTicket = environment.apiUrl + '/Ticket/'
  private urlUser = environment.apiUrl + '/User/'
  private urlArea = environment.apiUrl + '/Area/'

  private headers(token: string): { headers: HttpHeaders } {
    return { headers: new HttpHeaders({ 'Authorization': `Bearer ${token}` }) };
  }

  // === AUTH ===
  Login(obj: any) {
    return this.http.post(this.urlAuth + "login", obj)
  }

  RegistrarUsuario(obj: any) {
    return this.http.post(this.urlAuth + "register", obj)
  }

  // === TICKETS ===
  getTickets(token: string) {
    return this.http.get(this.urlTicket, this.headers(token))
  }

  getTicketById(id: number, token: string) {
    return this.http.get(this.urlTicket + id, this.headers(token))
  }

  getTicketDetail(id: number, token: string) {
    return this.http.get(this.urlTicket + id + '/detail', this.headers(token))
  }

  getTicketInbox(token: string) {
    return this.http.get(this.urlTicket + 'inbox', this.headers(token))
  }

  createTicket(dto: any, token: string) {
    return this.http.post(this.urlTicket, dto, this.headers(token))
  }

  updateTicket(id: number, dto: any, token: string) {
    return this.http.put(this.urlTicket + id, dto, this.headers(token))
  }

  deleteTicket(id: number, token: string) {
    return this.http.delete(this.urlTicket + id, this.headers(token))
  }

  getTicketMessages(ticketId: number, token: string) {
    return this.http.get(this.urlTicket + ticketId + '/messages', this.headers(token))
  }

  sendTicketMessage(ticketId: number, content: string, token: string) {
    return this.http.post(this.urlTicket + ticketId + '/messages', { content }, this.headers(token))
  }

  uploadTicketImage(ticketId: number, file: File, token: string) {
    const formData = new FormData();
    formData.append('file', file);
    const headers = new HttpHeaders({ 'Authorization': `Bearer ${token}` });
    return this.http.post(this.urlTicket + ticketId + '/images', formData, { headers })
  }

  // === AREAS ===
  getAreas(token: string) {
    return this.http.get(this.urlArea, this.headers(token))
  }

  // === USER MANAGEMENT ===
  getUsers(token: string) {
    return this.http.get(this.urlUser, this.headers(token))
  }

  updateUserRole(userId: number, role: string, token: string) {
    return this.http.put(this.urlUser + userId + '/role', { role }, this.headers(token))
  }

  updateUserArea(userId: number, areaId: number | null, token: string) {
    return this.http.put(this.urlUser + userId + '/area', { areaId }, this.headers(token))
  }
}
