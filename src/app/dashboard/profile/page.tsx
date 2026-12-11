'use client';

import { useState, useEffect } from 'react';
import { CheckCircle2, AlertCircle, Save, Users } from 'lucide-react';
import { normalizeUkPhone, formatPhoneForStorage } from '@/lib/phone';
import { formatDobInput, validateDob } from '@/lib/dateOfBirth';

export default function ProfilePage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [city, setCity] = useState('');
  const [postCode, setPostCode] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [dobMissing, setDobMissing] = useState(false);
  const [country, setCountry] = useState('United Kingdom');

  // Next of Kin
  const [nextOfKinName, setNextOfKinName] = useState('');
  const [nextOfKinRelationship, setNextOfKinRelationship] = useState('');
  const [nextOfKinPhone, setNextOfKinPhone] = useState('');
  const [nextOfKinEmail, setNextOfKinEmail] = useState('');
  const [nextOfKinAddress, setNextOfKinAddress] = useState('');

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/profile');
      if (res.ok) {
        const data = await res.json();
        setFirstName(data.firstName || '');
        setLastName(data.lastName || '');
        setEmail(data.email || '');
        setPhone(data.phone || '');
        setAddressLine1(data.addressLine1 || '');
        setAddressLine2(data.addressLine2 || '');
        setCity(data.city || '');
        setPostCode(data.postCode || '');
        setDateOfBirth(data.dateOfBirth || '');
        setDobMissing(!data.dateOfBirth);
        setCountry(data.country || 'United Kingdom');
        setNextOfKinName(data.nextOfKinName || '');
        setNextOfKinRelationship(data.nextOfKinRelationship || '');
        setNextOfKinPhone(data.nextOfKinPhone || '');
        setNextOfKinEmail(data.nextOfKinEmail || '');
        setNextOfKinAddress(data.nextOfKinAddress || '');
      } else {
        setErrorMsg('Failed to load user profile details.');
      }
    } catch (err) {
      setErrorMsg('A network error occurred while fetching profile.');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSuccessMsg('');
    setErrorMsg('');

    const validateUkPhoneNumber = (phoneStr: string) => {
      return normalizeUkPhone(phoneStr) !== null;
    };

    if (!validateUkPhoneNumber(phone)) {
      setErrorMsg('Please enter a valid UK phone number (e.g. 07700 900022).');
      setSaving(false);
      return;
    }

    const dobError = validateDob(dateOfBirth);
    if (dobError) {
      setErrorMsg(dobError);
      setSaving(false);
      return;
    }

    if (!nextOfKinName.trim()) {
      setErrorMsg('Next of kin full name is a mandatory field.');
      setSaving(false);
      return;
    }

    if (!nextOfKinPhone.trim()) {
      setErrorMsg('Next of kin phone number is a mandatory field.');
      setSaving(false);
      return;
    }

    if (!validateUkPhoneNumber(nextOfKinPhone)) {
      setErrorMsg('Next of kin phone number must be a valid UK number (e.g. 07700 900123).');
      setSaving(false);
      return;
    }

    try {
      const res = await fetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName,
          lastName,
          phone: formatPhoneForStorage(phone),
          addressLine1,
          addressLine2,
          city,
          postCode,
          country,
          nextOfKinName,
          nextOfKinRelationship,
          nextOfKinPhone: formatPhoneForStorage(nextOfKinPhone),
          nextOfKinEmail,
          nextOfKinAddress,
          dateOfBirth: dateOfBirth.trim(),
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setSuccessMsg('Profile details saved successfully.');
        setTimeout(() => setSuccessMsg(''), 4000);
      } else {
        setErrorMsg(data.error || 'Failed to save profile details.');
      }
    } catch (err) {
      setErrorMsg('An error occurred while saving profile.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="glass-panel flex-center" style={{ height: '350px', flexDirection: 'column', gap: '16px', backgroundColor: '#ffffff', borderRadius: '16px' }}>
        <div className="loading-spinner"></div>
        <span style={{ color: '#64748b', fontWeight: 500 }}>Loading My Details...</span>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '880px', margin: '0 auto', paddingBottom: '40px' }}>
      <h2 style={{ fontSize: '1.75rem', fontWeight: 700, color: '#1e293b', marginBottom: '24px', fontFamily: 'var(--font-family-title)' }}>
        My Details
      </h2>

      {successMsg && (
        <div style={{ backgroundColor: '#dcfce7', color: '#15803d', border: '1px solid #bbf7d0', padding: '14px 18px', borderRadius: '10px', fontSize: '0.9rem', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 600 }}>
          <CheckCircle2 size={18} />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div style={{ backgroundColor: '#fee2e2', color: '#b91c1c', border: '1px solid #fca5a5', padding: '14px 18px', borderRadius: '10px', fontSize: '0.9rem', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 600 }}>
          <AlertCircle size={18} />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {/* First Name & Last Name */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontWeight: 600, color: '#334155', fontSize: '0.9rem', marginBottom: '8px', display: 'block' }}>
              First Name <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <input
              type="text"
              required
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="Ayodeji Dev"
              className="form-input"
              style={{ width: '100%', padding: '12px 16px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '10px', fontSize: '0.95rem', color: '#1e293b' }}
            />
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontWeight: 600, color: '#334155', fontSize: '0.9rem', marginBottom: '8px', display: 'block' }}>
              Last Name <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <input
              type="text"
              required
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Eluyemi"
              className="form-input"
              style={{ width: '100%', padding: '12px 16px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '10px', fontSize: '0.95rem', color: '#1e293b' }}
            />
          </div>
        </div>

        {/* Phone Number & Email */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontWeight: 600, color: '#334155', fontSize: '0.9rem', marginBottom: '8px', display: 'block' }}>
              Phone Number <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="447449511010"
              className="form-input"
              style={{ width: '100%', padding: '12px 16px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '10px', fontSize: '0.95rem', color: '#1e293b' }}
            />
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontWeight: 600, color: '#334155', fontSize: '0.9rem', marginBottom: '8px', display: 'block' }}>
              Email
            </label>
            <input
              type="email"
              disabled
              value={email}
              className="form-input"
              style={{ width: '100%', padding: '12px 16px', backgroundColor: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '10px', fontSize: '0.95rem', color: '#64748b', cursor: 'not-allowed' }}
            />
          </div>
        </div>

        {/* Address Line 1 */}
        <div className="form-group" style={{ margin: 0 }}>
          <label className="form-label" style={{ fontWeight: 600, color: '#334155', fontSize: '0.9rem', marginBottom: '8px', display: 'block' }}>
            Address Line 1
          </label>
          <input
            type="text"
            value={addressLine1}
            onChange={(e) => setAddressLine1(e.target.value)}
            placeholder="Address Line 1"
            className="form-input"
            style={{ width: '100%', padding: '12px 16px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '10px', fontSize: '0.95rem', color: '#1e293b' }}
          />
        </div>

        {/* Address Line 2 */}
        <div className="form-group" style={{ margin: 0 }}>
          <label className="form-label" style={{ fontWeight: 600, color: '#334155', fontSize: '0.9rem', marginBottom: '8px', display: 'block' }}>
            Address Line 2
          </label>
          <input
            type="text"
            value={addressLine2}
            onChange={(e) => setAddressLine2(e.target.value)}
            placeholder="Address Line 2"
            className="form-input"
            style={{ width: '100%', padding: '12px 16px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '10px', fontSize: '0.95rem', color: '#1e293b' }}
          />
        </div>

        {/* City & Post Code */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontWeight: 600, color: '#334155', fontSize: '0.9rem', marginBottom: '8px', display: 'block' }}>
              City
            </label>
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="City"
              className="form-input"
              style={{ width: '100%', padding: '12px 16px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '10px', fontSize: '0.95rem', color: '#1e293b' }}
            />
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontWeight: 600, color: '#334155', fontSize: '0.9rem', marginBottom: '8px', display: 'block' }}>
              Post Code <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <input
              type="text"
              required
              value={postCode}
              onChange={(e) => setPostCode(e.target.value)}
              placeholder="223110"
              className="form-input"
              style={{ width: '100%', padding: '12px 16px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '10px', fontSize: '0.95rem', color: '#1e293b' }}
            />
          </div>
        </div>

        {/* Date of Birth */}
        <div className="form-group" style={{ margin: 0, maxWidth: '50%', minWidth: '220px' }}>
          <label className="form-label" style={{ fontWeight: 600, color: '#334155', fontSize: '0.9rem', marginBottom: '8px', display: 'block' }}>
            Date of Birth <span style={{ color: '#ef4444' }}>*</span> <span style={{ fontWeight: 400, fontSize: '0.78rem', color: '#64748b' }}>(DD/MM/YYYY)</span>
          </label>
          <input
            type="text"
            required
            inputMode="numeric"
            autoComplete="bday"
            maxLength={10}
            value={dateOfBirth}
            onChange={(e) => setDateOfBirth(formatDobInput(e.target.value))}
            placeholder="e.g. 15/06/1985"
            className="form-input"
            style={{ width: '100%', padding: '12px 16px', backgroundColor: dobMissing && !dateOfBirth ? '#FFFBEB' : '#f8fafc', border: `1px solid ${dobMissing && !dateOfBirth ? '#F59E0B' : '#cbd5e1'}`, borderRadius: '10px', fontSize: '0.95rem', color: '#1e293b' }}
          />
          {dobMissing && !dateOfBirth && (
            <span style={{ display: 'block', marginTop: '6px', fontSize: '0.78rem', color: '#B45309', fontWeight: 600 }}>
              Please add your date of birth to complete your membership record.
            </span>
          )}
        </div>

        {/* Country */}
        <div className="form-group" style={{ margin: 0, maxWidth: '50%' }}>
          <label className="form-label" style={{ fontWeight: 600, color: '#334155', fontSize: '0.9rem', marginBottom: '8px', display: 'block' }}>
            Country
          </label>
          <input
            type="text"
            disabled
            value="UNITED KINGDOM"
            className="form-input"
            style={{ width: '100%', padding: '12px 16px', backgroundColor: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '10px', fontSize: '0.95rem', color: '#64748b', cursor: 'not-allowed', fontWeight: 600 }}
          />
        </div>

        {/* --- NEXT OF KIN SECTION --- */}
        <div style={{ backgroundColor: '#FAF9F6', borderRadius: '12px', padding: '20px', border: '1px solid #ECE8E2', marginTop: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <Users size={18} style={{ color: '#0c4e43' }} />
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#111827', margin: 0 }}>
              Next of Kin Details
            </h3>
          </div>
          <p style={{ fontSize: '0.82rem', color: '#6B7280', marginBottom: '16px' }}>
            Emergency and nominated contact for your membership records.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '16px' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontWeight: 600, color: '#334155', fontSize: '0.9rem', marginBottom: '8px', display: 'block' }}>
                Full Name <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                type="text"
                required
                value={nextOfKinName}
                onChange={(e) => setNextOfKinName(e.target.value)}
                placeholder="e.g. Jane Doe"
                className="form-input"
                style={{ width: '100%', padding: '12px 16px', backgroundColor: '#FFFFFF', border: '1px solid #ECE8E2', borderRadius: '8px', fontSize: '0.95rem', color: '#111827' }}
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontWeight: 600, color: '#334155', fontSize: '0.9rem', marginBottom: '8px', display: 'block' }}>
                Relationship
              </label>
              <select
                value={nextOfKinRelationship}
                onChange={(e) => setNextOfKinRelationship(e.target.value)}
                className="form-select"
                style={{ width: '100%', padding: '12px 16px', backgroundColor: '#FFFFFF', border: '1px solid #ECE8E2', borderRadius: '8px', fontSize: '0.95rem', color: '#111827' }}
              >
                <option value="">Select relationship</option>
                <option value="Spouse">Spouse</option>
                <option value="Partner">Partner</option>
                <option value="Parent">Parent</option>
                <option value="Child">Child</option>
                <option value="Sibling">Sibling</option>
                <option value="Other Relative">Other Relative</option>
                <option value="Friend">Friend</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '16px' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontWeight: 600, color: '#334155', fontSize: '0.9rem', marginBottom: '8px', display: 'block' }}>
                Phone Number <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                type="tel"
                required
                value={nextOfKinPhone}
                onChange={(e) => setNextOfKinPhone(e.target.value)}
                placeholder="e.g. 07700 900123"
                className="form-input"
                style={{ width: '100%', padding: '12px 16px', backgroundColor: '#FFFFFF', border: '1px solid #ECE8E2', borderRadius: '8px', fontSize: '0.95rem', color: '#111827' }}
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontWeight: 600, color: '#334155', fontSize: '0.9rem', marginBottom: '8px', display: 'block' }}>
                Email Address
              </label>
              <input
                type="email"
                value={nextOfKinEmail}
                onChange={(e) => setNextOfKinEmail(e.target.value)}
                placeholder="e.g. nextofkin@example.com"
                className="form-input"
                style={{ width: '100%', padding: '12px 16px', backgroundColor: '#FFFFFF', border: '1px solid #ECE8E2', borderRadius: '8px', fontSize: '0.95rem', color: '#111827' }}
              />
            </div>
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontWeight: 600, color: '#334155', fontSize: '0.9rem', marginBottom: '8px', display: 'block' }}>
              Address
            </label>
            <input
              type="text"
              value={nextOfKinAddress}
              onChange={(e) => setNextOfKinAddress(e.target.value)}
              placeholder="e.g. 12 High Street, London, SW1A 1AA"
              className="form-input"
              style={{ width: '100%', padding: '12px 16px', backgroundColor: '#FFFFFF', border: '1px solid #ECE8E2', borderRadius: '8px', fontSize: '0.95rem', color: '#111827' }}
            />
          </div>
        </div>

        {/* Save Button */}
        <div style={{ display: 'flex', justifyContent: 'flex-start', marginTop: '20px' }}>
          <button
            type="submit"
            disabled={saving}
            className="btn btn-primary"
            style={{
              backgroundColor: '#0c4e43',
              color: '#ffffff',
              borderRadius: '10px',
              padding: '12px 36px',
              fontWeight: 600,
              fontSize: '0.95rem',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              border: 'none',
              cursor: 'pointer'
            }}
          >
            <Save size={16} />
            <span>{saving ? 'Saving...' : 'Save Profile'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
